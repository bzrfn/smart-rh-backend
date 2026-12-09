"""Validate Max's report against the disposable SQL service from this CI job."""
import json
import os
from pathlib import Path
import secrets
import subprocess


def main():
    root = Path(__file__).resolve().parents[2]
    port = int(os.environ['CI_SQL_PORT'])
    if not 1 <= port <= 65535:
        raise ValueError('Invalid CI SQL service port')
    settings = {
        'PATH': os.environ['PATH'], 'NODE_ENV': 'test', 'DOTENV_CONFIG_PATH': os.devnull,
        'AWS_EC2_METADATA_DISABLED': 'true', 'MAX_REPORT_CI': 'isolated-loopback-only',
        'DB_HOST': '127.0.0.1', 'DB_PORT': str(port), 'DB_NAME': 'smart_rh_ci',
        'DB_USER': 'rh_ci', 'DB_PASSWORD': 'solo-para-ci', 'JWT_SECRET': secrets.token_hex(32),
    }
    result = subprocess.run(['node','ops/max/report_ci.mjs'], cwd=root, env=settings,
                            text=True, capture_output=True, timeout=120)
    lines = [line for line in result.stdout.splitlines() if line.startswith('MAX_SQL_')]
    (root/'max-report-ci.json').write_text(json.dumps({'scope':'disposable-ci-sql','status':'passed' if result.returncode == 0 else 'failed','checks':lines},indent=2)+'\n')
    for line in lines:
        print(line, flush=True)
    if result.returncode:
        raise SystemExit('MAX_REPORT_CI_FAILED; see max-report-ci.json')


if __name__ == '__main__':
    main()
