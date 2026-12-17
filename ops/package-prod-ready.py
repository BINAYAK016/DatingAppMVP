#!/usr/bin/env python3
"""Package a clean source checkout and its already-built image; no private inputs."""
import gzip
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tarfile


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def package(source, output, commit):
    import re
    if not re.fullmatch(r'[a-f0-9]{40}', commit):
        raise SystemExit('Expected a full release commit.')
    source, output = Path(source).resolve(), Path(output).resolve()
    if subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip() != commit:
        raise SystemExit('Source commit differs from release.')
    if subprocess.check_output(['git', '-C', str(source), 'status', '--porcelain'], text=True).strip():
        raise SystemExit('Source checkout is not clean.')
    if (source / '.env').exists():
        raise SystemExit('Build checkout must not contain a private root .env.')
    if output == source or source in output.parents:
        raise SystemExit('Write the deployment bundle outside the source checkout.')
    image = 'sangai-api-prod-ready:' + commit[:12]
    info = json.loads(subprocess.check_output(['docker', 'image', 'inspect', image], text=True))[0]
    if info['Architecture'] != 'amd64' or info['Config']['Labels'].get('org.opencontainers.image.revision') != commit:
        raise SystemExit('Image architecture or revision mismatch.')
    output.mkdir(exist_ok=False)
    dist = source / 'apps/mobile/dist'
    if not (dist / 'index.html').is_file():
        raise SystemExit('Web export is missing.')
    web_files = {}
    for path in sorted(dist.rglob('*')):
        if path.is_symlink():
            raise SystemExit('Web export must not contain symlinks.')
        if path.is_file() and path.name != 'sangai-release.json':
            web_files[path.relative_to(dist).as_posix()] = sha(path)
    public = {'commit': commit, 'branch': 'feat/performance-optimization', 'billingEnabled': False, 'billingMode': 'test',
              'files': dict(web_files)}
    public_path = dist / 'sangai-release.json'
    public_path.write_text(json.dumps(public, indent=2) + '\n', encoding='utf-8', newline='\n')
    web_files['sangai-release.json'] = sha(public_path)
    with tarfile.open(output / 'web.tar.gz', 'w:gz') as archive:
        for name in sorted(web_files):
            archive.add(dist / name, arcname=name, recursive=False)
    # Binary image data never passes through text-mode stdout or shell quoting.
    proc = subprocess.Popen(['docker', 'image', 'save', image], stdout=subprocess.PIPE)
    try:
        with gzip.open(output / 'api-image.tar.gz', 'wb', compresslevel=1) as target:
            for block in iter(lambda: proc.stdout.read(1024 * 1024), b''):
                target.write(block)
    except BaseException:
        proc.terminate()
        proc.wait()
        raise
    finally:
        proc.stdout.close()
    if proc.wait() != 0:
        raise SystemExit('Docker image export failed; bundle is incomplete.')
    for name in ('deploy-prod-ready.sh', 'prod-ready-deploy.py'):
        (output / name).write_text((source / 'ops' / name).read_text(encoding='utf-8'), encoding='utf-8', newline='\n')
    manifest = {'commit': commit, 'image': image, 'imageId': info['Id'], 'architecture': info['Architecture'],
                'archives': {name: sha(output / name) for name in ('api-image.tar.gz', 'web.tar.gz')},
                'webFiles': web_files}
    (output / 'release.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8', newline='\n')
    entries = sorted(path for path in output.iterdir() if path.is_file())
    (output / 'SHA256SUMS').write_text(''.join(sha(p) + '  ' + p.name + '\n' for p in entries), encoding='utf-8', newline='\n')
    print('PASS: image/web bundle packaged with checksums and public source provenance.')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit('Usage: package-prod-ready.py SOURCE OUTPUT FULL_COMMIT')
    package(*sys.argv[1:])
