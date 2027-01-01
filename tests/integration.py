"""Exercise the compiled Bhash HTTP server, its SQLite state and access controls."""
import http.cookiejar
import json
import os
from pathlib import Path
import secrets
import socket
import sqlite3
import subprocess
import tempfile
import sys
import time
import unittest
import faulthandler
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
APP_JAR = os.environ.get('SEVA_TEST_JAR', 'build/seva.jar')


class Client:
    def __init__(self, origin):
        self.origin = origin
        self.http = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.csrf = ''

    def call(self, path, method='GET', body=None, csrf=True):
        print(method, path, flush=True)
        headers = {'Origin': self.origin}
        if csrf:
            headers['X-CSRF-Token'] = self.csrf
        payload = None if body is None else json.dumps(body).encode()
        if payload is not None:
            headers['Content-Type'] = 'application/json'
        req = urllib.request.Request(self.origin + path, data=payload, method=method, headers=headers)
        try:
            with self.http.open(req, timeout=20) as reply:
                raw = reply.read()
                value = json.loads(raw) if 'application/json' in reply.headers.get('Content-Type', '') else raw.decode()
                if isinstance(value, dict) and 'csrf' in value:
                    self.csrf = value['csrf']
                return reply.status, value
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode()


class WorkflowIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        (ROOT / 'test-results').mkdir(exist_ok=True)
        cls.temp = tempfile.TemporaryDirectory(prefix='seva-test-',dir=ROOT / 'test-results')
        cls.db = Path(cls.temp.name) / 'test.db'
        cls.password = secrets.token_urlsafe(24)
        for user, role in [('manager','admin'), ('agent','reader')]:
            env = dict(os.environ, BHASH_INITIAL_PASSWORD=cls.password)
            subprocess.run(['java','-jar',APP_JAR,f'--db={cls.db}',f'--init-user={user}',f'--role={role}'], cwd=ROOT,env=env,check=True,capture_output=True)
        # Fixture membership is explicit; production migration never assigns teams.
        with sqlite3.connect(cls.db) as connection:
            connection.execute("INSERT INTO account_teams(username,team) VALUES (?,?)",('agent','सेवा डेस्क'))
        connection.close()
        with socket.socket() as s:
            s.bind(('127.0.0.1',0))
            cls.port=s.getsockname()[1]
        cls.origin=f'http://127.0.0.1:{cls.port}'
        cls.start()

    @classmethod
    def start(cls):
        cls.log_path=Path(cls.temp.name)/'server.log'
        cls.log=cls.log_path.open('wb')
        command=['java','-jar',APP_JAR,f'--db={cls.db}',f'--port={cls.port}','--local=true'];env=dict(os.environ)
        if getattr(cls,'requires_extensions',False):
            with socket.socket() as connection:connection.bind(('127.0.0.1',0));env['SEVA_EXTENSION_PORT']=str(connection.getsockname()[1])
            command=[sys.executable,'scripts/start_platform.py',f'--db={cls.db}',f'--port={cls.port}','--local=true'];env['SEVA_TEST_JAR']=str((ROOT/APP_JAR).resolve())
        cls.process=subprocess.Popen(command,cwd=ROOT,env=env,stdout=cls.log,stderr=subprocess.STDOUT)
        for _ in range(100):
            if cls.process.poll() is not None:
                raise RuntimeError(cls.log_path.read_text(errors='replace'))
            try:
                if Client(cls.origin).call('/health')[0]==200:
                    return
            except OSError:
                time.sleep(.1)
        raise RuntimeError('Server did not become ready')

    @classmethod
    def stop(cls):
        if getattr(cls,'requires_extensions',False) and os.name=='nt':subprocess.run(['taskkill','/PID',str(cls.process.pid),'/T','/F'],capture_output=True)
        else:cls.process.terminate()
        cls.process.wait(timeout=15);cls.log.close()

    @classmethod
    def tearDownClass(cls):
        WorkflowIntegration.stop.__func__(cls)
        for attempt in range(20):
            try:cls.temp.cleanup();break
            except PermissionError:
                if os.name!='nt' or attempt==19:raise
                time.sleep(.1)

    def login(self, name):
        c=Client(self.origin)
        self.assertEqual(c.call('/session')[0],200)
        self.assertEqual(c.call('/login','POST',{'username':name,'password':self.password})[0],200)
        return c

    def test_workflow_access_and_persistence(self):
        anon=Client(self.origin)
        self.assertEqual(anon.call('/api/data')[0],401)
        admin=self.login('manager')
        agent=self.login('agent')
        asset={'id':'DB-001','name':'मुख्य डेटाबेस','kind':'डेटाबेस','owner':'संचालन','status':'सक्रिय'}
        self.assertEqual(agent.call('/api/assets','POST',asset)[0],403)
        self.assertEqual(admin.call('/api/assets','POST',asset,csrf=False)[0],403)
        self.assertEqual(admin.call('/api/assets','POST',asset)[0],201)
        self.assertEqual(admin.call('/api/assets','POST',asset)[0],409)
        self.assertEqual(admin.call('/api/assets','POST',dict(asset,id='APP-001',name='कर्मचारी पोर्टल'))[0],201)
        self.assertEqual(admin.call('/api/relations','POST',{'source':'APP-001','target':'DB-001'})[0],201)
        self.assertEqual(admin.call('/api/relations','POST',{'source':'DB-001','target':'DB-001'})[0],422)
        record={'kind':'change','title':'डेटाबेस अद्यतन','description':'पहले परीक्षण और वापसी योजना।','department':'सूचना प्रौद्योगिकी','priority':'2','ci':'DB-001'}
        self.assertEqual(agent.call('/api/records','POST',dict(record,priority='9'))[0],422)
        self.assertEqual(agent.call('/api/records','POST',dict(record,ci='MISSING'))[0],422)
        code,r=agent.call('/api/records','POST',record)
        self.assertEqual(code,201)
        rid=r['id']
        update={'status':'resolved','assignee':'agent'}
        self.assertEqual(agent.call('/api/records/'+rid,'PUT',update)[0],409)
        decision={'status':'approved','reason':'परीक्षण और वापसी योजना की समीक्षा पूरी।'}
        self.assertEqual(agent.call('/api/approvals/'+rid,'POST',decision)[0],403)
        self.assertEqual(admin.call('/api/approvals/'+rid,'POST',decision)[0],204)
        self.assertEqual(admin.call('/api/approvals/'+rid,'POST',decision)[0],409)
        self.assertEqual(agent.call('/api/records/'+rid,'PUT',dict(update,status='closed'))[0],409)
        self.assertEqual(agent.call('/api/records/'+rid,'PUT',update)[0],204)
        self.assertEqual(agent.call('/api/records/'+rid,'PUT',dict(update,status='closed'))[0],204)
        self.assertEqual(agent.call('/api/records/'+rid,'PUT',update)[0],409)
        text="<script>alert('test')</script> · हिंदी टिप्पणी"
        self.assertEqual(agent.call('/api/comments/'+rid,'POST',{'text':text})[0],201)
        self.assertEqual(agent.call('/api/comments/999999','POST',{'text':text})[0],404)
        for kind in ['incident','problem','request','hr','security','customer','procurement']:
            self.assertEqual(agent.call('/api/records','POST',dict(record,kind=kind,title="नेटवर्क ' जाँच "+kind))[0],201)
        code, result=admin.call('/api/data')
        self.assertEqual(code,200)
        self.assertEqual(len(result['records']),8)
        self.assertEqual(len(result['audit']),11)
        self.assertEqual(result['comments'][0]['text'],text)
        self.assertTrue(result['admin'])
        self.assertFalse(agent.call('/api/data')[1]['admin'])
        self.assertEqual(admin.call('/logout','POST')[0],204)
        self.assertEqual(admin.call('/api/data')[0],401)
        self.process.terminate()
        self.process.wait(timeout=15)
        self.log.close()
        self.start()
        # An old cookie cannot survive a process restart.
        self.assertEqual(agent.call('/api/data')[0],401)
        fresh=self.login('manager')
        self.assertEqual(len(fresh.call('/api/data')[1]['records']),8)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0],'ok')
        db.close()


if __name__=='__main__':
    faulthandler.dump_traceback_later(45, repeat=True)
    unittest.main(verbosity=2)
