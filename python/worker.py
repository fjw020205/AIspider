import json
import logging
import sys

protocol = sys.stdout
sys.stdout = sys.stderr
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
