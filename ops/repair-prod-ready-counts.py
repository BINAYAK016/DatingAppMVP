#!/usr/bin/env python3
"""Repair only the count query in the verified, already-built 1d0d4be bundle."""
import getpass
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tempfile

RELEASE = '1d0d4be0d8c5d0b56a2aea37589ce185a2f54e8c'
OLD = 'FROM matches ORDER BY 1;'
NEW = "FROM connections WHERE state='matched' ORDER BY 1;"
FILES = {'api-image.tar.gz', 'deploy-prod-ready.sh', 'prod-ready-deploy.py', 'release.json', 'web.tar.gz'}


def sha(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def repair(directory, repository, wrapper):
    os.umask(0o077)
    root = Path(directory).resolve(strict=True)
    manifest = json.loads((root / 'release.json').read_text())
    require(manifest.get('commit') == RELEASE, 'This repair is only for the prepared 1d0d4be release.')
    sums = root / 'SHA256SUMS'
    entries = {}
    for line in sums.read_text().splitlines():
        match = re.fullmatch(r'([a-f0-9]{64})  ([a-zA-Z0-9.-]+)', line)
        require(match is not None, 'Unexpected checksum-file format.')
        digest, name = match.groups()
        require(name not in entries, 'Duplicate checksum entry.')
        entries[name] = digest
    require(set(entries) == FILES, 'Unexpected bundle file list.')
    for name, digest in entries.items():
        path = root / name
        require(path.is_file() and not path.is_symlink() and sha(path) == digest, 'Original bundle checksum failed: ' + name)
    canonical = subprocess.check_output(['git', '-C', str(repository), 'show', RELEASE + ':ops/deploy-prod-ready.sh'])
    require(canonical.count(OLD.encode()) == 1, 'Unexpected original release helper.')
    fixed = canonical.replace(OLD.encode(), NEW.encode(), 1)
    script = root / 'deploy-prod-ready.sh'
    require(script.read_bytes() in (canonical, fixed), 'Helper differs beyond the known count-query correction.')
    query = re.search(r'^    "(SELECT .+ ORDER BY 1;)"$', fixed.decode(), re.M).group(1)
    result = subprocess.run([str(wrapper), 'exec', '-T', 'db', 'psql', '-X', '-q', '-U', 'sangai', '-d', 'sangai',
                             '-v', 'ON_ERROR_STOP=1', '-At', '-F', '\t', '-c', 'BEGIN READ ONLY; ' + query + ' COMMIT;'],
                            capture_output=True, text=True)
    require(result.returncode == 0, 'Read-only database preflight failed; no services were stopped.\n' + result.stderr.strip())
    rows = [line.split('\t') for line in result.stdout.splitlines() if line]
    require(len(rows) == 5 and all(len(row) == 2 and row[1].isdigit() for row in rows)
            and {row[0] for row in rows} == {'users', 'messages', 'posts', 'media', 'matches'},
            'Unexpected count-query result; no files were changed.')
    print('PASS: corrected count query executed in a read-only transaction; API stayed running.')
    for row in rows:
        print('\t'.join(row))
    if script.read_bytes() == fixed:
        print('PASS: this bundle already has the verified correction.')
        return
    backup = Path(tempfile.mkdtemp(prefix='count-query-before-', dir=root))
    shutil.copy2(script, backup / script.name)
    shutil.copy2(sums, backup / sums.name)
    entries[script.name] = hashlib.sha256(fixed).hexdigest()
    try:
        script.write_bytes(fixed)
        sums.write_text(''.join(digest + '  ' + name + '\n' for name, digest in entries.items()),
                        encoding='utf-8', newline='\n')
        subprocess.run(['bash', '-n', str(script)], check=True)
        for name, digest in entries.items():
            require(sha(root / name) == digest, 'Post-repair checksum mismatch.')
    except BaseException:
        shutil.copy2(backup / script.name, script)
        shutil.copy2(backup / sums.name, sums)
        raise
    print('BUNDLE COUNT-QUERY REPAIR VERIFIED')
    print('Only deploy-prod-ready.sh and its checksum entry changed; API/web archives were retained.')
    print('Original helper/checksums: ' + str(backup))


if __name__ == '__main__':
    require(platform.system() == 'Linux' and getpass.getuser() == 'ubuntu', 'Run on EC2 as ubuntu.')
    require(len(sys.argv) == 2, 'Usage: python3 repair-prod-ready-counts.py BUNDLE_DIRECTORY')
    repair(sys.argv[1], Path.home() / 'DatingAppMVP', Path.home() / 'sangai-compose')
