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
with urllib.request.urlopen(origin+'/app.js', timeout=30) as reply:
    script=reply.read().decode()
    assert 'function assignFromQueue' in script and 'मुझे सौंपें' in script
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
assert data['role']=='admin' and isinstance(data['teams'],list)
assert isinstance(data['team_members'],list)
assert all(set(member)=={'username','display_name','team'} for member in data['team_members'])
assert all(record['team'] for record in data['records'])
visible_ids={str(record['id']) for record in data['records']}
for collection in ('comments','approvals','audit'):
    assert all(str(row['record_id']) in visible_ids for row in data[collection])
if data['records']:
    record_id=str(data['records'][0]['id'])
    code,detail=client.call('/api/records/'+record_id)
    assert code==200 and [str(row['id']) for row in detail['records']]==[record_id]
assert client.call('/api/records/999999999')[0]==404
code,accounts=client.call('/api/users')
assert code==200
own=next(u for u in accounts['users'] if u['username']=='manoj')
assert own['active'] and own['role']=='admin'
assert 'password_hash' not in str(accounts)
assert client.call('/logout','POST')[0]==204
assert client.call('/api/data')[0]==401
print('Production login, record scopes, team migration, user-management API, secure cookie and logout: PASS')
