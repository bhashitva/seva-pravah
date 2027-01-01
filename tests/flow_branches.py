from saved_case_fixture import prepare_case
"""Real Bhash branching, immutable snapshots, approval order and scoped handoffs."""
import copy
import sqlite3
import unittest
from integration import WorkflowIntegration


class FlowBranches(unittest.TestCase):
    requires_extensions=True
    stop=classmethod(WorkflowIntegration.stop.__func__)
    setUpClass=classmethod(WorkflowIntegration.setUpClass.__func__)
    start=classmethod(WorkflowIntegration.start.__func__)
    tearDownClass=classmethod(WorkflowIntegration.tearDownClass.__func__)
    login=WorkflowIntegration.login

    def test_branches_and_sequential_approval_execution(self):
        admin=self.login('manager');creator=self.login('agent')
        for name,team in [('review-a','सेवा डेस्क'),('review-b','सुरक्षा दल'),('review-c','मानव संसाधन')]:
            self.assertEqual(admin.call('/api/users','POST',dict(username=name,display_name=name,password=self.password,role='approver',active=True,team=team,permissions=['records.write','approvals.manage']))[0],201)
        a=self.login('review-a');b=self.login('review-b');c=self.login('review-c')
        draft=dict(name='शाखा परीक्षण',kind='incident',priority='',team='सेवा डेस्क',approval='yes',
                   steps=[dict(name='सुरक्षा समीक्षा',team='सुरक्षा दल'),dict(name='मानव समीक्षा',team='मानव संसाधन')],
                   branches=[dict(name='अति आवश्यक',field='priority',value='1',team='मानव संसाधन',steps=[dict(name='पहली जाँच',team='सेवा डेस्क'),dict(name='दूसरी जाँच',team='सुरक्षा दल'),dict(name='अंतिम जाँच',team='मानव संसाधन')]),dict(name='वित्त विभाग',field='department',value='वित्त',team='सुरक्षा दल',steps=[])])
        def ticket(priority='2',department='संचालन',kind='incident'):
            code,value=creator.call('/api/records','POST',dict(kind=kind,title='क्रम परीक्षण',description='शाखा और स्वीकृति',department=department,priority=priority,ci=''));self.assertEqual(code,201);return value['id']
        def detail(rid,client=admin):
            code,value=client.call('/api/records/'+rid);self.assertEqual(code,200);return value
        def decide(client,rid,step,status='approved',expected=204):
            self.assertEqual(client.call('/api/approvals/'+rid,'POST',dict(status=status,reason='चरण समीक्षा पूरी',step=str(step)))[0],expected)
        legacy=ticket(kind='change')
        for change in [dict(steps='wrong'),dict(steps=[dict(name='',team='')]),dict(steps=[dict(name='जाँच',team='missing')]),dict(steps=[dict(name='जाँच',team='')]*6),dict(branches=draft['branches']*5),dict(branches=[draft['branches'][0]]*2),dict(branches=[dict(draft['branches'][0],field='script')]),dict(branches=[dict(draft['branches'][0],value='9')]),dict(kind='change',branches=[draft['branches'][1]])]:
            invalid=copy.deepcopy(draft);invalid.update(change);self.assertEqual(admin.call('/api/flows','POST',invalid)[0],422)
        code,result=admin.call('/api/flows','POST',draft);self.assertEqual(code,200);fid=result['id']
        def row():return next(f for f in admin.call('/api/flows')[1]['flows'] if f['id']==fid)
        prepare_case(admin,fid)
        self.assertEqual(admin.call(f'/api/flows/{fid}/publish','POST',dict(revision=row()['revision']))[0],200)
        default=ticket();self.assertEqual(detail(default)['records'][0]['team'],'सुरक्षा दल')
        self.assertEqual(a.call('/api/records/'+default)[0],404)
        self.assertEqual(c.call('/api/records/'+default)[0],404)
        decide(b,default,2,expected=409)
        self.assertEqual(b.call('/api/approvals/'+default,'POST',dict(status='approved',reason='पहचान नहीं'))[0],422)
        self.assertEqual(admin.call('/api/records/'+default+'/team','POST',dict(team='सेवा डेस्क'))[0],409)
        decide(b,default,1)
        state=detail(default);self.assertEqual(state['records'][0]['status'],'awaiting_approval');self.assertEqual(state['records'][0]['team'],'मानव संसाधन')
        self.assertEqual([s['status'] for s in state['approval_steps']],['approved','pending'])
        self.assertEqual(b.call('/api/records/'+default)[0],404)
        decide(admin,default,1,expected=409)
        self.assertEqual(admin.call('/api/records/'+default,'PUT',dict(status='resolved',assignee='मानव संसाधन'))[0],409)
        decide(c,default,2)
        self.assertEqual(detail(default)['records'][0]['status'],'in_progress');self.assertEqual(detail(default)['records'][0]['team'],'सेवा डेस्क')
        self.assertTrue(all(s['status']=='approved' for s in detail(default)['approval_steps']))
        decide(admin,default,2,expected=409)
        first=ticket('1','वित्त');state=detail(first)
        self.assertEqual(state['workflow_paths'][0]['name'],'अति आवश्यक')  # priority branch wins first match
        self.assertEqual(state['records'][0]['team'],'सेवा डेस्क')
        decide(creator,first,1,expected=403)
        decide(a,first,1);decide(b,first,2,'rejected')
        rejected=detail(first);self.assertEqual([s['status'] for s in rejected['approval_steps']],['approved','rejected','skipped'])
        self.assertEqual(rejected['records'][0]['status'],'rejected');self.assertEqual(rejected['records'][0]['team'],'मानव संसाधन')
        decide(admin,first,3,expected=409)
        no_approval=ticket('2','वित्त');self.assertEqual(detail(no_approval)['records'][0]['status'],'new');self.assertEqual(detail(no_approval)['approval_steps'],[])
        self.assertEqual(detail(no_approval)['workflow_paths'][0]['name'],'वित्त विभाग')
        in_flight=ticket('1');old=copy.deepcopy(draft);old['revision']=row()['revision'];old['branches'][0]['steps'][1]['team']='मानव संसाधन'
        for client in [a,b,c,creator]:
            visible=client.call('/api/data')[1];ids={r['id'] for r in visible['records']}
            for collection in ['approval_steps','workflow_paths']:
                self.assertTrue(all(item['record_id'] in ids for item in visible[collection]))
        self.assertEqual(admin.call(f'/api/flows/{fid}','PUT',old)[0],200)
        prepare_case(admin,fid)
        self.assertEqual(admin.call(f'/api/flows/{fid}/publish','POST',dict(revision=row()['revision']))[0],200)
        self.stop();self.start()
        admin=self.login('manager');creator=self.login('agent');a=self.login('review-a');b=self.login('review-b');c=self.login('review-c')
        # Helpers' explicit clients avoid relying on pre-restart cookie jars.
        state=detail(in_flight,admin);self.assertEqual(state['approval_steps'][1]['team'],'सुरक्षा दल')
        decide(a,in_flight,1);decide(b,in_flight,2);decide(c,in_flight,3)
        self.assertEqual(detail(in_flight,admin)['records'][0]['status'],'in_progress')
        self.assertEqual(admin.call('/api/approvals/'+legacy,'POST',dict(status='approved',reason='पुराने टिकट की समीक्षा'))[0],204)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT version FROM record_flow_paths WHERE record_id=?',(in_flight,)).fetchone()[0],1)
            self.assertEqual(db.execute('SELECT team FROM flow_path_steps WHERE flow_id=? AND version=2 AND path_position=1 AND position=2',(fid,)).fetchone()[0],'मानव संसाधन')
        db.close()
