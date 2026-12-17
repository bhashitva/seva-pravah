"""Interactive OAuth/MCP session. Credentials remain only in process memory."""
import base64
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import secrets
import sys
import subprocess
import urllib.parse
import urllib.request


def http(url, body, headers=None):
    config='url = '+json.dumps(url)+'\nrequest = "POST"\nsilent\nshow-error\nmax-time = 60\n'
    for k,v in (headers or {}).items():
        config+='header = '+json.dumps(k+': '+v)+'\n'
    config+='data = '+json.dumps(body.decode())+'\n'
    reply=subprocess.run(['curl.exe','--config','-','--include'],input=config,text=True,capture_output=True,check=True).stdout
    # Proxy CONNECT responses may precede the resource response.
    while reply.startswith('HTTP/'):
        head,reply=reply.split('\n\n',1)
        status=int(head.splitlines()[0].split()[1])
        if reply.startswith('HTTP/'):
            continue
        if status>=400:
            raise RuntimeError('HTTP '+str(status)+': '+reply[:300])
        return reply,dict(line.split(': ',1) for line in head.splitlines()[1:] if ': ' in line)
    raise RuntimeError('Unexpected HTTP response')


state=secrets.token_urlsafe(32)
verifier=secrets.token_urlsafe(48)
challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
result={}


class Callback(BaseHTTPRequestHandler):
    def do_GET(self):
        p=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        if p.get('state',[''])[0]!=state or 'code' not in p:
            self.send_error(400)
            return
        result['code']=p['code'][0]
        self.send_response(200)
        self.send_header('Content-Type','text/plain')
        self.end_headers()
        self.wfile.write(b'Hostinger connected. Return to Codex.')

    def log_message(self,*args):
        pass


server=HTTPServer(('127.0.0.1',0),Callback)
server.timeout=300
redirect=f'http://127.0.0.1:{server.server_port}/callback'
auth='https://auth.hostinger.com/api/external/v1/oauth-server/'
raw,_=http(auth+'register',json.dumps({'client_name':'Codex Seva Flow Deployment','redirect_uris':[redirect]}).encode(),{'Content-Type':'application/json'})
client=json.loads(raw)['client_id']
params={'response_type':'code','client_id':client,'redirect_uri':redirect,'state':state,'code_challenge':challenge,'code_challenge_method':'S256'}
print('SIGN_IN_URL '+auth+'authorize?'+urllib.parse.urlencode(params),flush=True)
server.handle_request()
server.server_close()
if 'code' not in result:
    sys.exit('Consent was not completed; no token issued.')
params={'grant_type':'authorization_code','code':result['code'],'redirect_uri':redirect,'client_id':client,'code_verifier':verifier}
raw,_=http(auth+'token',urllib.parse.urlencode(params).encode(),{'Content-Type':'application/x-www-form-urlencoded'})
token=json.loads(raw)['access_token']
headers={'Authorization':'Bearer '+token,'Content-Type':'application/json','Accept':'application/json, text/event-stream'}
counter=0


def rpc(method,params):
    global counter
    counter+=1
    raw,h=http('https://mcp.hostinger.com',json.dumps({'jsonrpc':'2.0','id':counter,'method':method,'params':params}).encode(),headers)
    for k,v in h.items():
        if k.lower()=='mcp-session-id':
            headers['Mcp-Session-Id']=v
    if raw.startswith('event:') or raw.startswith('data:'):
        raw=next(line[5:].strip() for line in raw.splitlines() if line.startswith('data:'))
    return json.loads(raw)


print(json.dumps(rpc('initialize',{'protocolVersion':'2024-11-05','capabilities':{},'clientInfo':{'name':'seva-deploy','version':'1'}})),flush=True)
print('CONNECTED. Send JSON {method,params} one per line.',flush=True)
for line in sys.stdin:
    try:
        command=json.loads(line)
        print(json.dumps(rpc(command['method'],command.get('params',{})),ensure_ascii=True),flush=True)
    except Exception as e:
        print(json.dumps({'error':str(e)}),flush=True)
