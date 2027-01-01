"""Exercise real Bhash authentication, Vedic hooks, SQLite commits and the job worker."""
import json
import os
from pathlib import Path
import secrets
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from integration import APP_JAR,Client,ROOT

class ExtensionPlatform(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        (ROOT/'test-results').mkdir(exist_ok=True)
        cls.temp=tempfile.TemporaryDirectory(prefix='extension-api-',dir=ROOT/'test-results');cls.db=Path(cls.temp.name)/'fixture.db';cls.password=secrets.token_urlsafe(24)
        env=dict(os.environ,BHASH_INITIAL_PASSWORD=cls.password,SEVA_TEST_JAR=str((ROOT/APP_JAR).resolve()))
        subprocess.run(['java','-jar',APP_JAR,f'--db={cls.db}','--init-user=developer','--role=admin'],cwd=ROOT,env=env,capture_output=True,check=True)
        def port():
            with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
        cls.port=port();env['SEVA_EXTENSION_PORT']=str(port());cls.origin=f'http://127.0.0.1:{cls.port}'
        cls.log_path=Path(cls.temp.name)/'platform.log';cls.log=cls.log_path.open('wb')
        cls.process=subprocess.Popen([sys.executable,'scripts/start_platform.py',f'--db={cls.db}',f'--port={cls.port}','--local=true'],cwd=ROOT,env=env,stdout=cls.log,stderr=cls.log)
        for _ in range(150):
            if cls.process.poll()is not None:raise RuntimeError(cls.log_path.read_text(errors='replace'))
            try:
                if Client(cls.origin).call('/health')[0]==200:break
            except OSError:time.sleep(.1)
        else:raise RuntimeError('Platform failed to start')
    @classmethod
    def tearDownClass(cls):
        if os.name=='nt':subprocess.run(['taskkill','/PID',str(cls.process.pid),'/T','/F'],capture_output=True)
        else:cls.process.terminate()
        cls.process.wait(timeout=20);cls.log.close()
        # Windows can release child-process SQLite handles just after taskkill returns.
        for attempt in range(20):
            try:cls.temp.cleanup();break
            except PermissionError:
                if os.name!='nt' or attempt==19:raise
                time.sleep(.1)
    def login(self,name='developer'):
        client=Client(self.origin);self.assertEqual(client.call('/session')[0],200);self.assertEqual(client.call('/login','POST',{'username':name,'password':self.password})[0],200);return client
    def ok(self,client,path,method='GET',body=None,status=200):
        code,result=client.call(path,method,body);self.assertEqual(code,status,result);return result
    def rule(self,c,source,**values):
        rule=self.ok(c,'/api/extensions/rules','POST',dict(name='Integration rule',target='server',table='records',operation='create',timing='before',mode='sync',source=source,**values))
        self.ok(c,f"/api/extensions/rules/{rule['id']}/publish",'POST',{'revision':rule['revision']});return rule
    def pause(self,c,r):self.ok(c,f"/api/extensions/rules/{r['id']}/pause",'POST',{})
    def create(self,c,title='Vedic integration'):
        return self.ok(c,'/api/records','POST',dict(kind='incident',title=title,description='Vedic fixture',priority='3',department='IT',ci=''),201)['id']
    def data(self,c,op,*args):return self.ok(c,'/api/extensions/data','POST',dict(op=op,args=list(args),request_id=secrets.token_hex(16)))['value']
    def test_platform_end_to_end(self):
        # Speculative browser connections must not block a Worker runtime download.
        with socket.create_connection(('127.0.0.1',self.port),timeout=2):
            time.sleep(.05);started=time.monotonic();self.assertEqual(Client(self.origin).call('/health')[0],200);self.assertLess(time.monotonic()-started,3)
        c=self.login();schema=self.ok(c,'/api/extensions/schema');self.assertTrue(any(t['name']=='records' and t['extendable'] for t in schema['tables']))
        self.ok(c,'/api/users','POST',dict(username='script-user',display_name='Script user',password=self.password,role='viewer',team='',active=True,permissions=['records.write']),201)
        user=self.login('script-user');self.assertEqual(user.call('/api/extensions/schema')[0],403)
        self.ok(c,'/api/extensions/tables','POST',dict(name='u_orders',label='Orders',access='owner'))
        self.ok(c,'/api/extensions/columns','POST',dict(table='u_orders',name='u_value',type='integer',default=0))
        self.ok(c,'/api/extensions/columns','POST',dict(table='records',name='u_score',type='integer',default=0))
        priority=self.rule(c,'वर्तमान.priority = "1"; वर्तमान.u_score = ७; वद("before");')
        identity=self.create(user)
        row=self.data(user,'query','records',[['id','=',int(identity)]],1)[0];self.assertEqual(row['priority'],'1');self.assertEqual(row['u_score'],7)
        own=self.data(user,'insert','u_orders',[['u_value',12]])
        self.assertEqual(self.data(user,'update','u_orders',[['id','=',own['id']]],[['u_value',14]]),1)
        self.assertEqual(self.data(user,'query','u_orders',[['u_value','>',12]])[0]['u_value'],14)
        self.assertEqual(self.data(c,'query','u_orders')[0]['created_by'],'script-user')
        # Immutable published source is retained when a new draft is saved.
        self.ok(c,'/api/extensions/rules/'+priority['id'],'PUT',{**priority,'source':'वर्तमान.priority = "2";'})
        second=self.create(c,'Published version remains active');self.assertEqual(self.data(c,'query','records',[['id','=',int(second)]])[0]['priority'],'1')
        self.pause(c,priority)
        veto=self.rule(c,'जोड़ो("u_orders", [["u_value", ९९]]); रद्द("Integration veto");')
        count=len(self.data(c,'query','records'));before=len(self.data(c,'query','u_orders'))
        status,error=user.call('/api/records','POST',dict(kind='incident',title='Vetoed',priority='3',department='IT'));self.assertEqual(status,422,error);self.assertIn('Integration veto',error)
        self.assertEqual(len(self.data(c,'query','records')),count);self.assertEqual(len(self.data(c,'query','u_orders')),before)
        self.pause(c,veto)
        after=self.ok(c,'/api/extensions/rules','POST',dict(name='After veto',target='server',table='records',operation='create',timing='after',mode='sync',source='जोड़ो("u_orders", [["u_value", ८८]]); रद्द("After veto");'))
        self.ok(c,f"/api/extensions/rules/{after['id']}/publish",'POST',{'revision':after['revision']})
        self.assertEqual(user.call('/api/records','POST',dict(kind='incident',title='After veto',priority='3',department='IT'))[0],422)
        self.assertEqual(len(self.data(c,'query','records')),count);self.assertEqual(len(self.data(c,'query','u_orders')),before);self.pause(c,after)
        # Durable async work is committed with its origin record and retains its actor.
        jobrule=self.ok(c,'/api/extensions/rules','POST',dict(name='Async order',target='server',table='records',operation='create',timing='after',mode='async',source='जोड़ो("u_orders", [["u_value", ४२]]);'))
        self.ok(c,f"/api/extensions/rules/{jobrule['id']}/publish",'POST',{'revision':jobrule['revision']});self.create(user,'Async ticket')
        for _ in range(80):
            jobs=self.ok(c,'/api/extensions/jobs')['jobs']
            if jobs and jobs[0]['state']in ['succeeded','failed']:break
            time.sleep(.1)
        self.assertEqual(jobs[0]['state'],'succeeded',jobs);self.assertEqual(self.data(user,'query','u_orders',[['u_value','=',42]])[0]['created_by'],'script-user');self.pause(c,jobrule)
        recursive=self.ok(c,'/api/extensions/rules','POST',dict(name='Bound async recursion',target='server',table='u_orders',operation='create',timing='after',mode='async',source='जोड़ो("u_orders", [["u_value", ९००]]);'))
        self.ok(c,f"/api/extensions/rules/{recursive['id']}/publish",'POST',{'revision':recursive['revision']});self.data(user,'insert','u_orders',[['u_value',900]])
        for _ in range(100):
            chain=[j for j in self.ok(c,'/api/extensions/jobs')['jobs'] if j['rule_id']==recursive['id']]
            if any(j['state']=='failed' for j in chain):break
            time.sleep(.1)
        self.assertTrue(any(j['state']=='failed' for j in chain),chain);self.assertLessEqual(len(self.data(user,'query','u_orders',[['u_value','=',900]])),3);self.pause(c,recursive)
        # Real debug stepping keeps its VM and working copy; writes never reach live rows.
        debug=self.ok(c,'/api/extensions/debug','POST',dict(target='server',table='u_orders',source='मान x = १;\nजोड़ो("u_orders", [["u_value", ७७]]);\nवद(x);',current={}))
        self.assertEqual(debug['result']['state'],'paused');identity=debug['id']
        step=self.ok(c,f'/api/extensions/debug/{identity}/resume','POST',{'mode':'step'});self.assertEqual(step['result']['state'],'paused')
        done=self.ok(c,f'/api/extensions/debug/{identity}/resume','POST',{'mode':'continue'});self.assertEqual(done['result']['state'],'completed',done)
        self.assertEqual(self.data(c,'query','u_orders',[['u_value','=',77]]),[]);self.ok(c,f'/api/extensions/debug/{identity}/stop','POST',{})
        # Client before-CRUD is staged and joins the same atomic Bhash transaction.
        stage=self.ok(user,'/api/extensions/client/start','POST',dict(table='records',operation='create'))
        self.ok(user,'/api/extensions/data','POST',dict(op='insert',args=['u_orders',[['u_value',55]]],client_operation=stage['id']))
        self.assertEqual(self.data(user,'query','u_orders',[['u_value','=',55]]),[])
        self.ok(user,'/api/records','POST',dict(kind='incident',title='Staged client',description='',priority='3',department='IT',ci='',_client_extension_run=stage['id']),201)
        self.assertEqual(len(self.data(user,'query','u_orders',[['u_value','=',55]])),1)
        self.assertTrue(self.ok(c,'/api/extensions/runs')['runs'])
        self.assertEqual(self.data(user,'delete','u_orders',[['id','=',own['id']]]),1)

if __name__=='__main__':unittest.main()
