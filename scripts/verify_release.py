"""Wait for an exact immutable release and verify HTTPS app health without secrets."""
import argparse
import re
import time
import urllib.request
import urllib.error

ORIGIN = 'https://itsm.bhashitva.org'


def read(path, timeout=15):
    request = urllib.request.Request(ORIGIN + path, headers={
        'Cache-Control': 'no-cache', 'User-Agent': 'seva-pravah-release-verifier/1.0'})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.read().decode('utf-8').strip()
    except urllib.error.HTTPError as error:
        raise ConnectionError(f'{path}: HTTP {error.code}: {error.reason}') from error
    except urllib.error.URLError as error:
        reason = error.reason
        raise ConnectionError(f'{path}: {type(reason).__name__}: {reason}') from error


def verify(revision, timeout):
    if not re.fullmatch('[0-9a-f]{40}', revision):
        raise ValueError('Invalid revision')
    if timeout <= 0:
        raise ValueError('Timeout must be positive')
    deadline = time.monotonic() + timeout
    def fetch(path):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError('Release verification deadline exceeded')
        return read(path, min(15, remaining))
    while True:
        try:
            observed = fetch('/version')
            if observed == revision:
                for path, marker in [('/health', 'ok'), ('/', 'सेवा प्रवाह'), ('/app.js', 'function assignFromQueue')]:
                    content = fetch(path)
                    if (path == '/health' and content != marker) or marker not in content:
                        raise ValueError(f'{path}: expected application content is missing')
                print('VERIFIED ' + revision + ' ' + ORIGIN, flush=True)
                return
            print(f'Waiting for revision: expected {revision}, observed {observed[:80]!r}', flush=True)
        except Exception as error:
            print(f'Waiting for release: {type(error).__name__}: {error}', flush=True)
        if time.monotonic() >= deadline:
            raise TimeoutError('Expected revision did not become healthy: ' + revision)
        time.sleep(min(10, max(0, deadline - time.monotonic())))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('revision')
    parser.add_argument('--timeout', type=int, default=840)
    arguments = parser.parse_args()
    verify(arguments.revision, arguments.timeout)
