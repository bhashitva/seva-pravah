"""Disposable loopback-only Bhash fixture for Playwright; never uses production data."""
from http.server import BaseHTTPRequestHandler, HTTPServer
import argparse
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time

from integration import Client, ROOT, APP_JAR

PASSWORD = os.environ['SEVA_BROWSER_PASSWORD']
ORIGIN = 'http://127.0.0.1:8765'


def login(name):
    client=Client(ORIGIN)
    assert client.call('/session')[0]==200
    assert client.call('/login','POST',{'username':name,'password':PASSWORD})[0]==200
    return client


def seed():
    admin=login('manager')
    for team in ['शाखा समीक्षा दल','शाखा मंजूरी दल','हिन्दी परीक्षण']:
        assert admin.call('/api/teams','POST',{'name':team})[0]==201
    for name,role,team,active,permissions in [
        ('alice','viewer','सेवा डेस्क',True,['records.write']),
        ('bob','viewer','',True,['records.write']),
        ('agent','agent','सेवा डेस्क',True,['records.write']),
        ('ध्रुव','agent','सेवा डेस्क',True,['records.write']),
        ('hr-agent','agent','मानव संसाधन',True,['records.write']),
        ('readonly','agent','सेवा डेस्क',True,[]),
        ('inactive','agent','सेवा डेस्क',False,['records.write']),
        ('unassigned','agent','',True,['records.write']),
        ('branch-user','viewer','',True,['records.write']),
        ('branch-admin','admin','',True,['records.write','approvals.manage','assets.manage','users.manage']),
        ('branch-review1','approver','शाखा समीक्षा दल',True,['records.write','approvals.manage']),
        ('branch-review2','approver','शाखा मंजूरी दल',True,['records.write','approvals.manage']),
        ('flow-user','viewer','',True,['records.write']),
        ('flow-admin','admin','',True,['records.write','approvals.manage','assets.manage','users.manage']),
        ('a11y-user','viewer','',True,['records.write']),
        ('locale-user','viewer','',True,['records.write']),
        ('locale-agent','agent','हिन्दी परीक्षण',True,['records.write']),
        ('locale-colleague','agent','हिन्दी परीक्षण',True,['records.write']),
        ('locale-admin','admin','',True,['records.write','approvals.manage','assets.manage','users.manage']),
        ('studio-admin','admin','',True,['records.write','approvals.manage','assets.manage','users.manage']),
        ('studio-user','viewer','',True,['records.write']),
        ('case-admin','admin','',True,['records.write','approvals.manage','assets.manage','users.manage']),
        ('script-flow-admin','admin','',True,['records.write','approvals.manage','assets.manage','users.manage']),
        ('script-flow-user','viewer','',True,['records.write']),
        ('a11y-admin','admin','',True,['records.write','approvals.manage','assets.manage','users.manage'])]:
        body=dict(username=name,display_name=name,role=role,team=team,active=active,permissions=permissions,password=PASSWORD)
        assert admin.call('/api/users','POST',body)[0]==201
    sessions={name:login(name) for name in ['alice','bob','agent']}
    sessions['manager']=admin
    sessions['a11y-user']=login('a11y-user')
    sessions['locale-user']=login('locale-user')
    records=[('alice','मेरा नेटवर्क टिकट','incident'),('alice','मेरी कर्मचारी सेवा','hr'),
             ('bob','बॉब का निजी टिकट','incident'),('agent','एजेंट का अपना टिकट','incident'),
             ('agent','एजेंट का कर्मचारी अनुरोध','hr'),('manager','मानव संसाधन गोपनीय','hr'),
             ('manager','प्रतिनिधि आवंटन परीक्षण','incident'),('manager','एकसाथ आवंटन परीक्षण','incident'),
             ('manager','लंबित परिवर्तन आवंटन','change'),('manager','बंद टिकट परीक्षण','incident'),
             ('manager','मोबाइल आवंटन परीक्षण','hr'),
             ('bob','मोबाइल कर्मचारी सेवा','hr'),
             ('a11y-user','सुगम्यता का अपना टिकट','incident'),
             ('manager','सुगम्यता आवंटन परीक्षण','incident'),
             ('locale-user','नया','incident'),
             ('manager','भाषा आवंटन','incident')]
    for owner,title,kind in records:
        code,result=sessions[owner].call('/api/records','POST',dict(kind=kind,title=title,description=title,department='आईटी',priority='3',ci=''))
        assert code==201,(code,result)
        if title=='भाषा आवंटन':
            assert admin.call('/api/records/'+result['id']+'/team','POST',{'team':'हिन्दी परीक्षण'})[0]==204
        if title=='बंद टिकट परीक्षण':
            for status in ['resolved','closed']:
                assert admin.call('/api/records/'+result['id'],'PUT',dict(status=status,assignee='agent'))[0]==204
    for client in sessions.values():assert client.call('/logout','POST')[0]==204


class Ready(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200 if self.path=='/ready' else 404)
        self.end_headers()
        self.wfile.write(b'ready')
    def log_message(self,*args):pass


def stop(*args):raise SystemExit(0)


def main():
    global ORIGIN
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8765)
    port=parser.parse_args().port
    if port not in [8765,8767,8769,8771,8773]:raise ValueError('Only reserved browser-fixture ports are allowed')
    ORIGIN=f'http://127.0.0.1:{port}'
    os.chdir(ROOT)
    (ROOT/'test-results').mkdir(exist_ok=True)
    signal.signal(signal.SIGTERM,stop)
    signal.signal(signal.SIGINT,stop)
    with tempfile.TemporaryDirectory(prefix='browser-db-',dir=ROOT/'test-results') as folder:
        db=Path(folder)/'fixture.db'
        env=dict(os.environ,BHASH_INITIAL_PASSWORD=PASSWORD)
        subprocess.run(['java','-jar',APP_JAR,f'--db={db}','--init-user=manager','--role=admin'],env=env,check=True,capture_output=True)
        with (ROOT/f'test-results/browser-server-{port}.log').open('wb') as log:
            env.update(SEVA_TEST_JAR=str((ROOT/APP_JAR).resolve()),SEVA_EXTENSION_PORT=str(port+100))
            server=subprocess.Popen([sys.executable,'scripts/start_platform.py',f'--db={db}',f'--port={port}','--host=127.0.0.1','--local=true'],env=env,stdout=log,stderr=subprocess.STDOUT)
            try:
                for _ in range(100):
                    if server.poll() is not None:raise RuntimeError('Fixture server exited; see browser-server.log')
                    try:
                        if Client(ORIGIN).call('/health')[0]==200:break
                    except OSError:pass
                    time.sleep(.1)
                else:raise RuntimeError('Fixture server did not start')
                seed()
                print(f'Disposable browser fixture ready on loopback port {port}',flush=True)
                with HTTPServer(('127.0.0.1',port+1),Ready) as ready:ready.serve_forever()
            finally:
                if server.poll() is None:
                    if os.name=='nt':subprocess.run(['taskkill','/PID',str(server.pid),'/T','/F'],capture_output=True)
                    else:server.terminate()
                server.wait(timeout=20)


if __name__=='__main__':main()
