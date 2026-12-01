#!/usr/bin/env python3
"""Run the exact deployment query against the existing schema, read-only by default."""
from pathlib import Path
import re
import subprocess

source = (Path(__file__).parent / 'deploy-prod-ready.sh').read_text()
query = re.search(r'^    "(SELECT .+ ORDER BY 1;)"$', source, re.M).group(1)
command = ['docker', 'exec', '-i', 'sangai-beta-db-1', 'psql', '-X', '-q', '-U', 'sangai', '-d', 'sangai',
           '-v', 'ON_ERROR_STOP=1', '-At', '-F', '\t']
result = subprocess.run(command, input='BEGIN READ ONLY;\n' + query + '\nROLLBACK;\n',
                        capture_output=True, text=True, check=True)
rows = dict(line.split('\t') for line in result.stdout.splitlines() if line)
assert set(rows) == {'users', 'messages', 'posts', 'media', 'matches'}
assert all(value.isdigit() for value in rows.values())
# Only this session's temporary connections table is populated. Public data is untouched.
fixture = """BEGIN;
CREATE TEMP TABLE connections (state text) ON COMMIT DROP;
INSERT INTO pg_temp.connections VALUES ('matched'),('matched'),('pending'),('declined'),('ended');
""" + query + '\nROLLBACK;\n'
result = subprocess.run(command, input=fixture, capture_output=True, text=True, check=True)
rows = dict(line.split('\t') for line in result.stdout.splitlines() if line)
assert rows['matches'] == '2', rows
assert source.index('counts > "$backup/counts.preflight.tsv"') < source.index('"$old_wrapper" stop api')
print('PASS: real schema count query, matched-only fixture, and preflight before API downtime.')
