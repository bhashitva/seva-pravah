"""Real workflow debugger sessions, actor scope and discarded database effects."""
import copy
import unittest
from extension_platform import ExtensionPlatform


class WorkflowDebugger(unittest.TestCase):
    setUpClass=classmethod(ExtensionPlatform.setUpClass.__func__)
    tearDownClass=classmethod(ExtensionPlatform.tearDownClass.__func__)
    login=ExtensionPlatform.login
    ok=ExtensionPlatform.ok
    data=ExtensionPlatform.data

    def test_sample_step_debugging_is_scoped_and_never_commits(self):
        admin=self.login()
        for name,role in [('debug-user','viewer'),('debug-other','admin')]:
            self.ok(admin,'/api/users','POST',dict(username=name,display_name=name,password=self.password,role=role,team='',active=True,permissions=['records.write']),201)
        user=self.login('debug-user');other=self.login('debug-other')
        self.ok(admin,'/api/extensions/tables','POST',dict(name='u_debug_sample',label='Debug sample',access='owner'))
        self.ok(admin,'/api/extensions/columns','POST',dict(table='u_debug_sample',name='u_value',type='integer',default=0))
        self.ok(admin,'/api/extensions/columns','POST',dict(table='records',name='u_debug_score',type='integer',default=0))
        self.data(admin,'insert','u_debug_sample',[['u_value',99]])
        source='मान अंक = २;\nमान प = खोजो("record_approval_steps", [["record_id", "=", वर्तमान.id]]);\nजोड़ो("u_debug_sample", [["u_value", अंक]]);\nबदलो("records", [["id", "=", वर्तमान.id]], [["u_debug_score", अंक]]);\nवद(खोजो("u_debug_sample"));'
        body=dict(source=source,current={'priority':'1'},as_user='debug-user',workflow_step=dict(name='Sample step',path_position=1,path_name='Urgent',position=0,after_step=0,mode='async',work_team='सेवा डेस्क',steps=[dict(name='Review',team='')]),breakpoints=[3])
        counts=self.ok(admin,'/api/extensions/jobs');flows=self.ok(admin,'/api/flows');records=self.data(admin,'query','records')
        self.assertEqual(user.call('/api/extensions/debug','POST',body)[0],403)
        started=self.ok(admin,'/api/extensions/debug','POST',body);identity=started['id'];result=started['result']
        self.assertEqual(result['state'],'paused');self.assertEqual(result['snapshot']['line'],1)
        self.assertEqual(result['snapshot']['current']['id'],-1)
        self.assertEqual(other.call(f'/api/extensions/debug/{identity}/resume','POST',{'mode':'step'})[0],404)
        self.assertEqual(admin.call('/api/extensions/debug','POST',body)[0],409)
        result=self.ok(admin,f'/api/extensions/debug/{identity}/resume','POST',{'mode':'step'})['result']
        self.assertEqual(result['snapshot']['globals']['अंक'],2);self.assertEqual(result['snapshot']['line'],2)
        result=self.ok(admin,f'/api/extensions/debug/{identity}/resume','POST',{'mode':'continue','breakpoints':[3]})['result']
        self.assertEqual(result['snapshot']['line'],3);self.assertEqual(len(result['snapshot']['globals']['प']),1)
        self.assertTrue(result['snapshot']['frames'])
        result=self.ok(admin,f'/api/extensions/debug/{identity}/resume','POST',{'mode':'over'})['result']
        self.assertEqual(result['snapshot']['line'],4)
        result=self.ok(admin,f'/api/extensions/debug/{identity}/resume','POST',{'mode':'continue'})['result']
        self.assertEqual(result['state'],'completed');self.assertTrue(result['simulation']);self.assertTrue(result['effects'])
        self.assertNotIn('99',str(result['logs']))
        self.ok(admin,f'/api/extensions/debug/{identity}/stop','POST',{})
        self.assertEqual(self.data(admin,'query','records'),records)
        self.assertEqual(self.data(admin,'query','u_debug_sample')[0]['u_value'],99)
        self.assertEqual(len(self.data(admin,'query','u_debug_sample')),1)
        self.assertEqual(self.ok(admin,'/api/extensions/jobs'),counts);self.assertEqual(self.ok(admin,'/api/flows'),flows)
        self.assertEqual(admin.call(f'/api/extensions/debug/{identity}/resume','POST',{'mode':'step'})[0],404)
        # Invalid samples and breakpoints fail before allocating a stored session.
        for key,value in [('current',[]),('current',{'id':1}),('current',{'u_debug_score':'bad'}),('source','x'*8193),('breakpoints',[100]),('breakpoints',[True]),('record_id','1')]:
            invalid=copy.deepcopy(body);invalid[key]=value
            self.assertEqual(admin.call('/api/extensions/debug','POST',invalid)[0],422,(key,value))
        # Read-only current matches production; runtime failures keep their source frames.
        for code,message in [('वर्तमान.title = "changed";','read-only'),('वद(अनिर्धारित);','')]:
            changed={**body,'source':code,'breakpoints':[]};run=self.ok(admin,'/api/extensions/debug','POST',changed)
            result=self.ok(admin,f"/api/extensions/debug/{run['id']}/resume",'POST',{'mode':'continue'})['result']
            self.assertEqual(result['state'],'error');self.assertIn(message,str(result['logs']))
            self.ok(admin,f"/api/extensions/debug/{run['id']}/stop",'POST',{})
        # After-approval context uses the selected branch and the updated review snapshot.
        approved=copy.deepcopy(body);approved['workflow_step']['after_step']=1;approved['source']='वद(संदर्भ.workflow.approval_steps[०].status); वद(वर्तमान.status);';approved['breakpoints']=[]
        run=self.ok(admin,'/api/extensions/debug','POST',approved)
        result=self.ok(admin,f"/api/extensions/debug/{run['id']}/resume",'POST',{'mode':'out'})['result']
        self.assertEqual(result['state'],'completed');self.assertIn('approved',str(result['logs']))
        self.assertIn('in_progress',str(result['logs']))
        self.ok(admin,f"/api/extensions/debug/{run['id']}/stop",'POST',{})


if __name__=='__main__':unittest.main()
