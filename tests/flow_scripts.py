from saved_case_fixture import prepare_case
"""Real Bhash/Vedic workflow execution, snapshots, rollback and permissions."""
import copy
import time
import os
import socket
import subprocess
import sqlite3
import threading
import unittest
from extension_platform import ExtensionPlatform
from integration import APP_JAR,Client,ROOT


class FlowScriptSteps(unittest.TestCase):
    setUpClass=classmethod(ExtensionPlatform.setUpClass.__func__)
    tearDownClass=classmethod(ExtensionPlatform.tearDownClass.__func__)
    login=ExtensionPlatform.login
    ok=ExtensionPlatform.ok
    data=ExtensionPlatform.data

    def test_worker_writes_do_not_break_ticket_transactions(self):
        admin=self.login();stop=threading.Event();writes=[];errors=[]
        def worker_writes():
            db=sqlite3.connect(self.db,timeout=10,isolation_level=None)
            try:
                db.execute("INSERT INTO ext_meta(key,value) VALUES ('concurrency_probe',0)")
                while not stop.is_set():
                    # Job leases can commit writes without changing data_revision.
                    db.execute("UPDATE ext_meta SET value=value+1 WHERE key='concurrency_probe'")
                    writes.append(1);stop.wait(.0002)
            except Exception as error:errors.append(error)
            finally:
                db.execute("DELETE FROM ext_meta WHERE key='concurrency_probe'");db.close()
        thread=threading.Thread(target=worker_writes);thread.start()
        try:
            for index in range(120):
                self.ok(admin,'/api/records','POST',dict(kind='customer',title=f'Concurrent workflow {index}',description='',priority='4',department='IT',ci=''),201)
        finally:stop.set();thread.join(timeout=15)
        self.assertFalse(thread.is_alive());self.assertFalse(errors,errors);self.assertGreater(len(writes),20)

    def test_versioned_steps_transactions_jobs_and_scope(self):
        admin=self.login()
        for name in ['flow-maker','flow-other']:
            self.ok(admin,'/api/users','POST',dict(username=name,display_name=name,password=self.password,role='viewer',team='',active=True,permissions=['records.write']),201)
        maker=self.login('flow-maker');other=self.login('flow-other')
        self.ok(admin,'/api/extensions/tables','POST',dict(name='u_flowlog',label='Workflow log',access='owner'))
        for name,kind in [('u_marker','text'),('u_order','integer'),('u_actor','text')]:
            self.ok(admin,'/api/extensions/columns','POST',dict(table='u_flowlog',name=name,type=kind))
        self.ok(admin,'/api/extensions/columns','POST',dict(table='records',name='u_flow_score',type='integer',default=0))
        def source(marker):
            return 'मान ग = कुल(खोजो("u_flowlog", [], १००)); जोड़ो("u_flowlog", [["u_marker", "'+marker+'"], ["u_order", ग + १], ["u_actor", संदर्भ.user.username]]);'
        def script(name,after,mode='sync',code=None):
            return dict(name=name,after_step=str(after),mode=mode,source=code or source(name))
        start=script('start',0,code='यदि (वर्तमान.team != "सेवा डेस्क") { रद्द("Workflow team context missing"); } बदलो("records", [["id", "=", वर्तमान.id]], [["u_flow_score", ५]]); '+source('start'))
        check=script('check',0,code='यदि (वर्तमान.u_flow_score != ५) { रद्द("Earlier script change missing"); } मान प = खोजो("record_approval_steps", [["record_id", "=", वर्तमान.id]]); यदि (कुल(प) != २) { रद्द("Approval snapshot missing"); } '+source('check'))
        draft=dict(name='Script workflow',kind='incident',priority='',team='सेवा डेस्क',approval='yes',steps=[dict(name='Review one',team=''),dict(name='Review two',team='')],scripts=[script('middle',1),start,check,script('finish',2,'async')],branches=[dict(name='Urgent branch',field='priority',value='1',team='सेवा डेस्क',steps=[],scripts=[script('branch',0)])])
        draft['scripts'][0]['source']='मान प = खोजो("record_approval_steps", [["record_id", "=", वर्तमान.id], ["position", "=", १], ["status", "=", "approved"]]); यदि (कुल(प) != १) { रद्द("Updated approval missing"); } '+source('middle')
        self.assertEqual(maker.call('/api/flows','POST',draft)[0],403)
        invalid=copy.deepcopy(draft);invalid['scripts'][0]['after_step']='3';self.assertEqual(admin.call('/api/flows','POST',invalid)[0],422)
        invalid=copy.deepcopy(draft);invalid['scripts'][0]['mode']='client';self.assertEqual(admin.call('/api/flows','POST',invalid)[0],422)
        invalid=copy.deepcopy(draft);invalid['scripts'][0]['source']='x'*8193;self.assertEqual(admin.call('/api/flows','POST',invalid)[0],422)
        invalid=copy.deepcopy(draft);invalid['scripts']*=3;self.assertEqual(admin.call('/api/flows','POST',invalid)[0],422)
        fid=self.ok(admin,'/api/flows','POST',draft)['id']
        def catalog():return self.ok(admin,'/api/flows')
        def row():return next(f for f in catalog()['flows'] if f['id']==fid)
        def save(value):self.ok(admin,f'/api/flows/{fid}','PUT',{**value,'revision':row()['revision']})
        def publish():prepare_case(admin,fid);self.ok(admin,f'/api/flows/{fid}/publish','POST',dict(revision=row()['revision']))
        def create(client=admin,priority='2',expected=201):
            code,result=client.call('/api/records','POST',dict(kind='incident',title='Workflow script fixture',description='',department='IT',priority=priority,ci='',custom={'u_flow_score':0}))
            self.assertEqual(code,expected,result);return result['id'] if code==201 else result
        def detail(identity,client=admin):return self.ok(client,'/api/records/'+identity)
        def approve(identity,step,status='approved',expected=204):return self.ok(admin,'/api/approvals/'+identity,'POST',dict(status=status,reason='Fixture decision',step=str(step)),expected)
        publish();identity=create()
        incomplete=copy.deepcopy(draft);incomplete.pop('scripts');incomplete['revision']=row()['revision'];self.assertEqual(admin.call(f'/api/flows/{fid}','PUT',incomplete)[0],422)
        state=detail(identity);self.assertEqual(state['records'][0]['u_flow_score'] if 'u_flow_score' in state['records'][0] else self.data(admin,'query','records',[['id','=',int(identity)]])[0]['u_flow_score'],5)
        self.assertEqual([r['u_marker'] for r in sorted(self.data(admin,'query','u_flowlog'),key=lambda r:r['u_order'])],['start','check'])
        self.assertEqual(sorted(s['state'] for s in state['script_steps']),['succeeded','succeeded','waiting','waiting'])
        self.assertEqual(other.call('/api/records/'+identity)[0],404)
        # Re-publishing and pausing never replace an existing ticket's source.
        changed=copy.deepcopy(draft);changed['scripts'][0]['source']=source('NEW middle');save(changed);publish()
        self.ok(admin,f'/api/flows/{fid}/pause','POST',dict(revision=row()['revision']))
        approve(identity,1);approve(identity,1,expected=409)
        self.assertIn('middle',[r['u_marker'] for r in self.data(admin,'query','u_flowlog')]);self.assertNotIn('NEW middle',[r['u_marker'] for r in self.data(admin,'query','u_flowlog')])
        approve(identity,2)
        for _ in range(100):
            state=detail(identity)
            if all(s['state']=='succeeded' for s in state['script_steps']):break
            time.sleep(.1)
        self.assertTrue(all(s['state']=='succeeded' for s in state['script_steps']),state['script_steps'])
        self.assertEqual([r['u_marker'] for r in sorted(self.data(admin,'query','u_flowlog'),key=lambda r:r['u_order'])],['start','check','middle','finish'])
        publish();branch=create(maker,'1');branch_state=detail(branch,maker)
        self.assertEqual([s['name'] for s in branch_state['script_steps']],['branch']);self.assertEqual(branch_state['script_steps'][0]['state'],'succeeded')
        self.assertEqual(self.data(maker,'query','u_flowlog')[0]['u_actor'],'flow-maker');self.assertEqual(self.data(other,'query','record_flow_scripts'),[])
        # Rejection skips future scripts and never schedules their async work.
        rejected=create();approve(rejected,1,'rejected');self.assertEqual(sorted(s['state'] for s in detail(rejected)['script_steps']),['skipped','skipped','succeeded','succeeded'])
        # A failing step after approval rolls back the decision and its own writes.
        veto=copy.deepcopy(draft);veto['scripts']=[script('veto',1,code=source('must roll back')+' रद्द("Workflow veto");')];save(veto);publish();blocked=create()
        approve(blocked,1,expected=422);self.assertEqual(detail(blocked)['approval_steps'][0]['status'],'pending');self.assertEqual(detail(blocked)['script_steps'][0]['state'],'waiting')
        self.assertEqual(self.data(admin,'query','u_flowlog',[['u_marker','=','must roll back']]),[])
        # Creation veto includes the ticket, approvals and all step data in rollback.
        veto['scripts']=[script('create veto',0,code=source('create rollback')+' रद्द("Create veto");')];save(veto);publish();before=len(self.data(admin,'query','records'));create(expected=422)
        self.assertEqual(len(self.data(admin,'query','records')),before);self.assertEqual(self.data(admin,'query','u_flowlog',[['u_marker','=','create rollback']]),[])
        # Async failures preserve the ticket and update/retry its durable receipt.
        asynchronous=copy.deepcopy(draft);asynchronous['scripts']=[script('async failure',0,'async','रद्द("Async workflow failure");')];save(asynchronous);publish();async_id=create()
        for _ in range(100):
            if detail(async_id)['script_steps'][0]['state']=='failed':break
            time.sleep(.1)
        self.assertEqual(detail(async_id)['script_steps'][0]['state'],'failed')
        job=self.ok(admin,'/api/extensions/jobs')['jobs'][0];self.assertTrue(job['rule_id'].startswith('flow:'));self.ok(admin,f"/api/extensions/jobs/{job['id']}/retry",'POST',{})
        for _ in range(100):
            if detail(async_id)['script_steps'][0]['state']=='failed':break
            time.sleep(.1)
        self.assertEqual(detail(async_id)['script_steps'][0]['state'],'failed');self.assertEqual(detail(async_id)['records'][0]['status'],'awaiting_approval')
        # Syntax and forbidden imports fail publication, retaining the last version.
        previous=row()['published_version'];bad=copy.deepcopy(draft);bad['scripts']=[script('invalid',0,code='मान = ;')];save(bad)
        self.assertEqual(admin.call(f'/api/flows/{fid}/publish','POST',dict(revision=row()['revision']))[0],422);self.assertEqual(row()['published_version'],previous)
        bad['scripts'][0]['source']='आवाहन "../../data/private";';save(bad);self.assertEqual(admin.call(f'/api/flows/{fid}/publish','POST',dict(revision=row()['revision']))[0],422)
        self.assertEqual(maker.call('/api/extensions/data','POST',dict(op='query',args=['flow_path_scripts',[]]))[0],403)
        self.assertTrue(any(str(r['rule_id']).startswith('flow:') for r in self.ok(admin,'/api/extensions/runs')['runs']))
        # A plain Java launch must fail closed, not silently bypass published steps.
        with socket.socket() as connection:connection.bind(('127.0.0.1',0));port=connection.getsockname()[1]
        env=dict(os.environ);env.pop('SEVA_EXTENSION_URL',None);env.pop('SEVA_EXTENSION_TOKEN',None)
        with open(self.log_path.parent/'legacy.log','wb') as log:
            legacy=subprocess.Popen(['java','-jar',APP_JAR,f'--db={self.db}',f'--port={port}','--local=true'],cwd=ROOT,env=env,stdout=log,stderr=log)
            try:
                client=Client(f'http://127.0.0.1:{port}')
                for _ in range(100):
                    try:
                        if client.call('/health')[0]==200:break
                    except OSError:time.sleep(.1)
                self.ok(client,'/session');self.ok(client,'/login','POST',dict(username='developer',password=self.password))
                self.assertEqual(client.call('/api/records','POST',dict(kind='incident',title='Runtime disabled',description='',department='IT',priority='2',ci=''))[0],503)
            finally:legacy.terminate();legacy.wait(timeout=15)


if __name__=='__main__':unittest.main()
