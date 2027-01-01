"""Entire draft workflows run through the real Bhash API and Vedic interpreter."""
import copy
import unittest
from extension_platform import ExtensionPlatform


class WorkflowSimulation(unittest.TestCase):
    setUpClass=classmethod(ExtensionPlatform.setUpClass.__func__)
    tearDownClass=classmethod(ExtensionPlatform.tearDownClass.__func__)
    login=ExtensionPlatform.login
    ok=ExtensionPlatform.ok
    data=ExtensionPlatform.data

    def test_routing_approvals_scripts_jobs_rollback_and_isolation(self):
        admin=self.login()
        for name,role,team in [('sim-creator','viewer',''),('sim-reviewer','approver','मानव संसाधन')]:
            self.ok(admin,'/api/users','POST',dict(username=name,display_name=name,password=self.password,role=role,team=team,active=True,permissions=['records.write','approvals.manage'] if role=='approver' else ['records.write']),201)
        user=self.login('sim-creator')
        self.ok(admin,'/api/extensions/tables','POST',dict(name='u_simulation',label='Simulation trace',access='owner'))
        self.ok(admin,'/api/extensions/columns','POST',dict(table='u_simulation',name='u_name',type='text'))
        self.ok(admin,'/api/extensions/columns','POST',dict(table='records',name='u_sim_score',type='integer',default=0))
        self.ok(admin,'/api/extensions/tables','POST',dict(name='u_sim_reference',label='Reference data',access='shared'))
        self.ok(admin,'/api/extensions/columns','POST',dict(table='u_sim_reference',name='u_name',type='text'))
        self.data(admin,'insert','u_sim_reference',[['u_name','reference']])
        before=(self.ok(admin,'/api/flows'),self.ok(admin,'/api/extensions/jobs'),self.data(admin,'query','records'))
        def script(name,boundary,source=None,mode='sync'):
            return dict(name=name,after_step=str(boundary),mode=mode,source=source or 'जोड़ो("u_simulation", [["u_name", "'+name+'"]]);')
        steps=[dict(name='People review',team='मानव संसाधन'),dict(name='Security review',team='सुरक्षा दल')]
        scripts=[script('score',0,'बदलो("records", [["id", "=", वर्तमान.id]], [["u_sim_score", ३]]);'),script('read score',0,'यदि (वर्तमान.u_sim_score != ३) { रद्द("Staged score missing"); }'),script('background start',0,mode='async'),script('middle',1,'मान प = खोजो("record_approval_steps", [["record_id", "=", वर्तमान.id], ["status", "=", "approved"]]); यदि (कुल(प) != १) { रद्द("Approval snapshot missing"); }'),script('finish',2,'यदि (वर्तमान.status != "in_progress") { रद्द("Final status missing"); } वद(संदर्भ.workflow.path_name);')]
        draft=dict(name='Whole draft',kind='incident',priority='',team='सेवा डेस्क',approval='no',steps=[],scripts=[script('fallback',0)],branches=[dict(name='Urgent first',field='priority',value='1',team='सेवा डेस्क',steps=steps,scripts=scripts),dict(name='HR later',field='department',value='HR',team='मानव संसाधन',steps=[],scripts=[])])
        body=dict(workflow=draft,current={'priority':'1','department':'HR'},as_user='sim-creator')
        self.assertEqual(user.call('/api/extensions/debug','POST',body)[0],403)
        def start(value=body):
            r=self.ok(admin,'/api/extensions/debug','POST',value);return r['id'],r['result']
        def resume(identity,mode,**extra):return self.ok(admin,f'/api/extensions/debug/{identity}/resume','POST',dict(mode=mode,**extra))['result']
        def advance(identity,result):
            for _ in range(20):
                if result['state']!='paused':return result
                result=resume(identity,'continue')
            self.fail('Simulation did not leave its script boundary')
        def stop(identity):self.ok(admin,f'/api/extensions/debug/{identity}/stop','POST',{})
        identity,result=start();self.assertEqual(result['match']['path_name'],'Urgent first');self.assertEqual(len(result['match']['checks']),1)
        self.assertEqual(result['state'],'paused');result=resume(identity,'step');self.assertTrue(result['snapshot']['frames'])
        result=advance(identity,result);self.assertEqual(result['state'],'approval');self.assertEqual(result['current']['u_sim_score'],3)
        self.assertEqual(result['current']['team'],'मानव संसाधन');self.assertEqual(result['jobs'][0]['state'],'queued')
        self.assertEqual(self.data(admin,'query','u_simulation'),[])
        self.assertEqual(admin.call(f'/api/extensions/debug/{identity}/resume','POST',dict(mode='approve',approval_position=1,decision_actor='sim-creator'))[0],403)
        result=advance(identity,resume(identity,'approve',approval_position=1,reason='first decision'))
        self.assertEqual(result['approval']['position'],2);self.assertEqual(result['current']['team'],'सुरक्षा दल')
        self.assertEqual(admin.call(f'/api/extensions/debug/{identity}/resume','POST',dict(mode='approve',approval_position=1))[0],409)
        self.assertEqual(admin.call(f'/api/extensions/debug/{identity}/resume','POST',dict(mode='approve',approval_position=2,decision_actor='sim-reviewer'))[0],403)
        result=advance(identity,resume(identity,'approve',approval_position=2));self.assertEqual(result['state'],'background')
        self.assertEqual(result['current']['status'],'in_progress');self.assertEqual(result['current']['team'],'सेवा डेस्क')
        result=advance(identity,resume(identity,'background'));self.assertEqual(result['state'],'completed');self.assertEqual(result['outcome'],'passed')
        self.assertTrue(all(s['state']=='succeeded' for s in result['steps']));self.assertEqual(result['jobs'][0]['actor'],'sim-creator');stop(identity)
        # Fallback and root trigger mismatch are explicit and do not run another path.
        identity,result=start({**body,'current':{'priority':'2','department':'IT'}});result=advance(identity,result)
        self.assertEqual(result['match']['path_position'],0);self.assertEqual(result['state'],'completed');stop(identity)
        identity,result=start({**body,'current':{'kind':'customer','priority':'1'}});self.assertEqual(result['state'],'no_match');self.assertIsNone(result['current']);stop(identity)
        # Rejection skips future scripts; already queued work remains independently runnable.
        identity,result=start();result=advance(identity,result);result=resume(identity,'reject',approval_position=1)
        self.assertEqual(result['current']['status'],'rejected');self.assertEqual(result['workflow']['approval_steps'][1]['status'],'skipped')
        self.assertEqual([s['state'] for s in result['steps']][-2:],['skipped','skipped'])
        result=advance(identity,resume(identity,'background'));self.assertEqual(result['state'],'rejected');stop(identity)
        # A synchronous veto rolls back the entire approval transition, retaining prior work.
        veto=copy.deepcopy(body);veto['workflow']['branches'][0]['scripts'][3]['source']='जोड़ो("u_simulation", [["u_name", "rollback"]]); रद्द("Simulation veto");'
        identity,result=start(veto);result=advance(identity,result);result=advance(identity,resume(identity,'approve',approval_position=1))
        self.assertEqual(result['state'],'error');self.assertEqual(result['approval']['position'],1)
        self.assertEqual(result['workflow']['approval_steps'][0]['status'],'pending');self.assertEqual(result['current']['u_sim_score'],3)
        self.assertNotIn('u_simulation',[e['table'] for e in result['effects']]);stop(identity)
        # Creation failure leaves no synthetic ticket. Async failure rolls back only its job.
        veto=copy.deepcopy(body);veto['workflow']['branches'][0]['scripts'][0]['source']='रद्द("Creation veto");'
        identity,result=start(veto);result=advance(identity,result);self.assertEqual(result['state'],'error');self.assertIsNone(result['current']);stop(identity)
        bad_job=copy.deepcopy(body);bad_job['workflow']['branches'][0]['scripts'][2]['source']='खोजो("u_sim_reference"); जोड़ो("u_simulation", [["u_name", "async rollback"]]); रद्द("Job veto");'
        bad_job['workflow']['branches'][0]['scripts'][3]['source']+=' मान ग = खोजो("u_sim_reference"); यदि (कुल(ग) != १) { रद्द("Read cache lost after rollback"); }'
        identity,result=start(bad_job);result=advance(identity,result);result=advance(identity,resume(identity,'background'))
        self.assertEqual(result['state'],'approval');self.assertEqual(result['jobs'][0]['state'],'failed');self.assertEqual(result['outcome'],'failed');self.assertEqual(result['current']['u_sim_score'],3)
        self.assertNotIn('u_simulation',[e['table'] for e in result['effects']])
        result=advance(identity,resume(identity,'approve',approval_position=1));self.assertEqual(result['state'],'approval');self.assertEqual(result['approval']['position'],2);stop(identity)
        # A reviewer can queue a job, then lose ticket access at the team handoff.
        lost_access=copy.deepcopy(body);lost_access['workflow']['branches'][0]['scripts'][2]['mode']='sync'
        lost_access['workflow']['branches'][0]['scripts'][3]['mode']='async'
        identity,result=start(lost_access);result=advance(identity,result)
        result=resume(identity,'approve',approval_position=1,decision_actor='sim-reviewer')
        self.assertEqual(result['current']['team'],'सुरक्षा दल');self.assertEqual(result['jobs'][0]['actor'],'sim-reviewer')
        result=resume(identity,'background');self.assertEqual(result['state'],'approval');self.assertEqual(result['jobs'][0]['state'],'failed')
        self.assertTrue(any(e['event']=='background_access_denied' for e in result['history']));stop(identity)
        # Definition limits apply before a session is saved.
        for change in ['duplicate','limit','required','sample']:
            invalid=copy.deepcopy(body)
            if change=='duplicate':invalid['workflow']['branches'].append(copy.deepcopy(invalid['workflow']['branches'][0]))
            if change=='limit':invalid['workflow']['branches'][0]['scripts']*=2
            if change=='required':invalid['workflow']['kind']='change'
            if change=='sample':invalid['current']={'id':10}
            self.assertEqual(admin.call('/api/extensions/debug','POST',invalid)[0],422,change)
        self.assertEqual(self.data(admin,'query','u_simulation'),[])
        self.assertEqual((self.ok(admin,'/api/flows'),self.ok(admin,'/api/extensions/jobs'),self.data(admin,'query','records')),before)


if __name__=='__main__':unittest.main()
