"""Persisted examples gate real Bhash publication, never cached or client verdicts."""
import copy
import sqlite3
import unittest
from extension_platform import ExtensionPlatform


class FlowTestCases(unittest.TestCase):
    setUpClass=classmethod(ExtensionPlatform.setUpClass.__func__)
    tearDownClass=classmethod(ExtensionPlatform.tearDownClass.__func__)
    login=ExtensionPlatform.login
    ok=ExtensionPlatform.ok
    data=ExtensionPlatform.data

    def test_saved_cases_replay_and_gate_every_publication(self):
        c=self.login()
        self.ok(c,'/api/users','POST',dict(username='case-user',display_name='Case user',password=self.password,role='viewer',team='',active=True,permissions=['records.write']),201)
        viewer=self.login('case-user')
        self.ok(c,'/api/extensions/columns','POST',dict(table='records',name='u_case_score',type='integer',default=0))
        scripts=[dict(name='Creation',after_step='0',mode='sync',source='बदलो("records", [["id", "=", वर्तमान.id]], [["u_case_score", ३]]);'),dict(name='Review',after_step='1',mode='sync',source='बदलो("records", [["id", "=", वर्तमान.id]], [["u_case_score", ५]]);'),dict(name='Background',after_step='2',mode='async',source='वद("case background");')]
        model=dict(name='Case-gated draft',kind='incident',priority='',team='सेवा डेस्क',approval='no',steps=[],scripts=[],branches=[dict(name='Urgent',field='priority',value='1',team='सेवा डेस्क',steps=[dict(name='One',team=''),dict(name='Two',team='')],scripts=scripts)])
        fid=self.ok(c,'/api/flows','POST',model)['id'];base='/api/extensions/flow-tests/'+fid
        def flow():return next(f for f in self.ok(c,'/api/flows')['flows'] if f['id']==fid)
        def publish(status=200):return self.ok(c,f'/api/flows/{fid}/publish','POST',{'revision':flow()['revision'],'tests_passed':True},status)
        def save_model():self.ok(c,'/api/flows/'+fid,'PUT',{**model,'revision':flow()['revision']})
        publish(409);self.assertEqual(flow()['published_version'],'0')
        case=dict(name='Urgent approval example',creator='case-user',sample={'priority':'1'},actions=[dict(mode='approve',approval_position=1),dict(mode='approve',approval_position=2),dict(mode='background')],expected=dict(outcome='passed',state='completed',path_position=1,current={'status':'in_progress','u_case_score':5},approvals=['approved','approved'],scripts=['succeeded','succeeded','succeeded'],jobs=['succeeded'],logs_contains=['case background']))
        self.assertEqual(viewer.call(base)[0],403);self.assertEqual(viewer.call(base,'POST',case)[0],403)
        self.assertEqual(viewer.call(base+'/run','POST',{})[0],403)
        self.assertEqual(self.data(c,'query','records'),[])
        created=self.ok(c,base,'POST',case);identity=created['id']
        listed=self.ok(c,base)['cases'][0];self.assertEqual(listed['creator'],'case-user');self.assertEqual(listed['actions'][0]['decision_actor'],'developer')
        result=self.ok(c,base+'/run','POST',{});self.assertTrue(result['passed'],result)
        self.assertEqual(self.ok(c,base)['cases'][0]['last_run']['passed'],True)
        publish();self.assertEqual(flow()['published_version'],'1')
        # A changed source invalidates old success and cannot be approved by a forged client flag.
        model['branches'][0]['scripts'][1]['source']='बदलो("records", [["id", "=", वर्तमान.id]], [["u_case_score", ९]]);';save_model()
        self.assertTrue(self.ok(c,base)['cases'][0]['last_run']['stale']);publish(409)
        self.assertEqual(flow()['published_version'],'1');failed=self.ok(c,base+'/run','POST',{})
        self.assertFalse(failed['passed']);self.assertEqual(failed['results'][0]['differences'][0]['field'],'current.u_case_score')
        case['expected']['current']['u_case_score']=9
        self.ok(c,base+'/'+identity,'PUT',{**case,'revision':1})
        self.assertEqual(c.call(base+'/'+identity,'PUT',{**case,'revision':1})[0],409)
        self.assertIsNone(self.ok(c,base)['cases'][0]['last_run']);publish();self.assertEqual(flow()['published_version'],'2')
        # Assertions on arrays/branch/logs and unfinished decision lists are real gates.
        for change in ['branch','approvals','scripts','jobs','log','unfinished']:
            bad=copy.deepcopy(case)
            if change=='branch':bad['expected']['path_position']=0
            if change=='approvals':bad['expected']['approvals']=['rejected']
            if change=='scripts':bad['expected']['scripts']=['failed']
            if change=='jobs':bad['expected']['jobs']=['failed']
            if change=='log':bad['expected']['logs_contains']=['not in output']
            if change=='unfinished':bad['actions']=[]
            extra=self.ok(c,base,'POST',bad);publish(409)
            self.ok(c,base+'/'+extra['id'],'DELETE',{'revision':1})
        # Live actor permission changes are checked again even if a cached run passed.
        self.assertTrue(self.ok(c,base+'/run','POST',{})['passed'])
        with sqlite3.connect(self.db) as db:db.execute("DELETE FROM user_permissions WHERE username='case-user' AND permission='records.write'")
        db.close()
        publish(409)
        with sqlite3.connect(self.db) as db:db.execute("INSERT INTO user_permissions VALUES ('case-user','records.write')")
        db.close()
        self.assertEqual(self.data(c,'query','records'),[]);self.assertEqual(self.ok(c,'/api/extensions/jobs')['jobs'],[])
        self.assertEqual(c.call('/api/extensions/data','POST',dict(op='query',args=['flow_sim_cases',[]]))[0],403)
        # Deletion removes its receipt and restores the no-case publication block.
        self.ok(c,base+'/'+identity,'DELETE',{'revision':2});self.assertEqual(self.ok(c,base)['cases'],[]);publish(409)
        # Persistence survives a fresh connection, and malformed definitions never become cases.
        fallback=dict(name='Fallback',sample={'priority':'2'},actions=[],expected={'outcome':'passed','state':'completed','path_position':0})
        item=self.ok(c,base,'POST',fallback)
        with sqlite3.connect(self.db) as db:self.assertEqual(db.execute('SELECT name FROM flow_sim_cases WHERE id=?',(item['id'],)).fetchone()[0],'Fallback')
        db.close()
        for bad in [{**fallback,'sample':{'id':1}},{**fallback,'expected':{}},{**fallback,'expected':{'outcome':'passed','typo':True}},{**fallback,'actions':[{'mode':'step'}]},{**fallback,'creator':'missing-account'}]:self.assertEqual(c.call(base,'POST',bad)[0],422)
        publish();self.assertEqual(flow()['published_version'],'3')


if __name__=='__main__':unittest.main()
