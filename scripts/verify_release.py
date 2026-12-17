"""Wait for an exact immutable release and verify HTTPS app health without secrets."""
import argparse
import re
import time
import urllib.request

ORIGIN = 'https://itsm.bhashitva.org'


def read(path):
    request = urllib.request.Request(ORIGIN + path, headers={'Cache-Control': 'no-cache'})
    with urllib.request.urlopen(request, timeout=15) as response:
        return response.read().decode('utf-8').strip()


def verify(revision, timeout):
    if not re.fullmatch('[0-9a-f]{40}', revision):
        raise ValueError('Invalid revision')
    deadline = time.monotonic() + timeout
    while True:
        try:
            if read('/version') == revision:
                assert read('/health') == 'ok'
                assert 'सेवा प्रवाह' in read('/')
                assert 'function assignFromQueue' in read('/app.js')
                print('VERIFIED ' + revision + ' ' + ORIGIN, flush=True)
                return
        except Exception as error:
            print('Waiting for release: ' + type(error).__name__, flush=True)
        if time.monotonic() >= deadline:
            raise TimeoutError('Expected revision did not become healthy: ' + revision)
        time.sleep(10)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('revision')
    parser.add_argument('--timeout', type=int, default=840)
    arguments = parser.parse_args()
    verify(arguments.revision, arguments.timeout)
