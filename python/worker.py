import json
import logging
import os
import sys


def configure(env=os.environ, stdout=None, stderr=None):
    if stdout is None:
        stdout = sys.stdout
        sys.stdout = sys.stderr
    if stderr is None:
        stderr = sys.stderr
    stdout.reconfigure(encoding='utf-8')
    spec = env.get('AISPIDER_STDERR_ENCODING') or 'utf-8'
    name, _, errors = spec.partition(':')
    stderr.reconfigure(encoding=name, errors=errors or 'replace')
    return stdout


def main():
    protocol = configure()
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s', stream=sys.stderr)
    from desktop import DesktopDriver
    driver = DesktopDriver()
    try:
        for line in sys.stdin:
            request = json.loads(line)
            reply = {'id': request['id']}
            try:
                reply['result'] = driver.run(request)
            except Exception as e:
                reply['error'] = str(e) if isinstance(e, ValueError) else type(e).__name__
            print(json.dumps(reply, ensure_ascii=False), file=protocol, flush=True)
    finally:
        driver.close()


if __name__ == '__main__':
    main()
