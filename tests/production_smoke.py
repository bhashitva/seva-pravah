"""Read-only production checks using the privately saved initial administrator."""
from pathlib import Path
import ssl
import sys
import urllib.request

sys.path.insert(0,str(Path(__file__).parent))
from integration import Client

origin='https://itsm.bhashitva.org'
with urllib.request.urlopen(origin, timeout=30) as reply:
    assert reply.status==200
    assert 'सेवा प्रवाह' in reply.read().decode()
    assert "default-src 'self'" in reply.headers['Content-Security-Policy']
    print('HTTPS, certificate validation, page content and CSP: PASS')
with urllib.request.urlopen(origin+'/users.js', timeout=30) as reply:
    assert reply.status==200 and 'उपयोगकर्ता प्रशासन' in reply.read().decode()
client=Client(origin)
assert client.call('/health')[0]==200
assert client.call('/api/data')[0]==401
code,session=client.call('/session')
assert code==200
credential_file=Path(__file__).resolve().parents[1]/'data/admin-access.txt'
password=next(line.removeprefix('Password: ') for line in credential_file.read_text().splitlines() if line.startswith('Password: '))
assert client.call('/login','POST',{'username':'manoj','password':password})[0]==200
code,data=client.call('/api/data')
assert code==200 and data['admin'] is True
assert 'users.manage' in data['permissions']
code,accounts=client.call('/api/users')
assert code==200
own=next(u for u in accounts['users'] if u['username']=='manoj')
assert own['active'] and own['role']=='admin'
assert 'password_hash' not in str(accounts)
assert client.call('/logout','POST')[0]==204
assert client.call('/api/data')[0]==401
print('Production login, administrator migration, user-management API, secure cookie and logout: PASS')
