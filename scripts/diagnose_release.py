"""Read-only public-endpoint probes; no deployment credentials or app sessions."""
import concurrent.futures
import json
import os
import socket
import ssl
import subprocess
import sys
import urllib.error
import urllib.request

HOST = 'itsm.bhashitva.org'


def probe(name, action):
    try:
        return {'probe': name, 'result': action()}
    except Exception as error:
        return {'probe': name, 'error': repr(error), 'reason': repr(getattr(error, 'reason', None))}


def http(agent=None):
    headers = {'Cache-Control': 'no-cache'}
    if agent:
        headers['User-Agent'] = agent
    with urllib.request.urlopen(urllib.request.Request('https://' + HOST + '/version', headers=headers), timeout=12) as response:
        return {'status': response.status, 'revision': response.read(256).decode().strip()}


def tcp(port):
    with socket.create_connection((HOST, port), timeout=10) as connection:
        return {'peer': connection.getpeername()}


def tls():
    with socket.create_connection((HOST, 443), timeout=10) as connection:
        with ssl.create_default_context().wrap_socket(connection, server_hostname=HOST) as secure:
            return {'version': secure.version(), 'issuer': secure.getpeercert().get('issuer')}


def curl():
    result = subprocess.run(['curl', '-4', '--fail', '--silent', '--show-error', '--connect-timeout', '10', '--max-time', '15',
                             '-w', '\nHTTP %{http_code} peer %{remote_ip} TLS %{ssl_verify_result}\n', 'https://' + HOST + '/version'],
                            capture_output=True, text=True, timeout=20)
    return {'exit': result.returncode, 'stdout': result.stdout.strip(), 'stderr': result.stderr.strip()}


if __name__ == '__main__':
    print('Proxy variables present:', sorted(k for k in os.environ if k.lower() in ('https_proxy', 'http_proxy', 'all_proxy', 'no_proxy')), flush=True)
    probes = [('dns', lambda: socket.getaddrinfo(HOST, 443, type=socket.SOCK_STREAM)),
              ('tcp-443', lambda: tcp(443)), ('tcp-80', lambda: tcp(80)), ('tls', tls),
              ('urllib-default', http), ('urllib-agent', lambda: http('seva-pravah-release-verifier/1.0')), ('curl-ipv4', curl)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(probes)) as pool:
        results=list(pool.map(lambda item: probe(*item), probes))
        for result in results:
            print(json.dumps(result, ensure_ascii=True), flush=True)
    if any('error' in result for result in results if result['probe']!='tcp-80') or any(result.get('result',{}).get('exit',0) for result in results if result['probe']=='curl-ipv4'):
        sys.exit(1)
