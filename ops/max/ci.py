"""Exercise Max against the isolated MongoDB service supplied by CI."""
import json
import os
from pathlib import Path
import secrets
import subprocess
import uuid


def main():
    root = Path(__file__).resolve().parents[2]
    port = int(os.environ['CI_MONGO_PORT'])
    if not 1 <= port <= 65535:
        raise ValueError('Invalid CI MongoDB port')
    settings = {
        'PATH': os.environ['PATH'], 'NODE_ENV': 'test',
        'DOTENV_CONFIG_PATH': os.devnull, 'AWS_EC2_METADATA_DISABLED': 'true',
        'MONGO_URI': f'mongodb://127.0.0.1:{port}', 'MONGO_DB': 'smart_rh_ci',
        'JWT_SECRET': secrets.token_hex(32),
    }
    report = {'scope': 'isolated-ci-mongodb', 'status': 'failed'}
    try:
        result = subprocess.run(['node', 'ops/max/probe_max.mjs', str(root), uuid.uuid4().hex],
                                cwd=root, env=settings, text=True, capture_output=True, timeout=180)
        lines = [line for line in result.stdout.splitlines() if line.startswith('MAX_')]
        report.update(status='passed' if result.returncode == 0 else 'failed', checks=lines)
        for line in lines:
            print(line, flush=True)
        if result.returncode != 0:
            raise RuntimeError('MAX_CI_FAILED; see the sanitized check report')
    finally:
        (root / 'max-ci.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    main()
