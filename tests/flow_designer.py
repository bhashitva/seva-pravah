from saved_case_fixture import prepare_case
"""Exercise the real Bhash designer, published routing and immutable ticket snapshots."""
import sqlite3
import unittest
from integration import WorkflowIntegration, Client


class FlowDesigner(unittest.TestCase):
    requires_extensions=True
    stop=classmethod(WorkflowIntegration.stop.__func__)
    setUpClass=classmethod(WorkflowIntegration.setUpClass.__func__)
    start=classmethod(WorkflowIntegration.start.__func__)
    tearDownClass=classmethod(WorkflowIntegration.tearDownClass.__func__)
    login=WorkflowIntegration.login
    def test_designer_versions_and_runtime(self):
        admin=self.login('manager'); agent=self.login('agent')
        draft=dict(name='अति आवश्यक सहायता',kind='incident',priority='1',team='मानव संसाधन',approval='yes')
        self.assertEqual(Client(self.origin).call('/api/flows')[0],401)
        for path,method,body in [('/api/flows','GET',None),('/api/flows','POST',draft),('/api/flows/1','PUT',dict(draft,revision='1')),('/api/flows/1/publish','POST',{'revision':'1'}),('/api/flows/1/pause','POST',{'revision':'1'})]:
            self.assertEqual(agent.call(path,method,body)[0],403)
        self.assertEqual(admin.call('/api/flows','POST',draft,csrf=False)[0],403)
        for invalid in [dict(draft,team='missing'),dict(draft,kind='code'),dict(draft,priority='9'),dict(draft,approval='script'),dict(draft,name=''),dict(draft,kind='change',approval='no'),dict(draft,kind='procurement',approval='no')]:
            self.assertEqual(admin.call('/api/flows','POST',invalid)[0],422)
        def create(values):
            code,result=admin.call('/api/flows','POST',values);self.assertEqual(code,200);return result['id']
        def row(fid):
            code,result=admin.call('/api/flows');self.assertEqual(code,200)
            return next(f for f in result['flows'] if f['id']==fid)
        def action(fid,name,expected=200):
            revision=row(fid)['revision'];
            if name=='publish':prepare_case(admin,fid)
            self.assertEqual(admin.call(f'/api/flows/{fid}/{name}','POST',{'revision':revision})[0],expected)
            return revision
        def ticket(priority='1',**extra):
            values=dict(kind='incident',title='डिज़ाइनर परीक्षण',description='सुरक्षित प्रवाह',department='संचालन',priority=priority,ci='');values.update(extra)
            creator=admin if 'team' in extra else agent
            code,result=creator.call('/api/records','POST',values);self.assertEqual(code,201)
            record=admin.call('/api/records/'+result['id'])[1]['records'][0];return record
        fid=create(draft)
        self.assertEqual(ticket()['team'],'सेवा डेस्क')  # drafts never execute
        old_revision=action(fid,'publish')
        self.assertEqual(admin.call(f'/api/flows/{fid}/pause','POST',{'revision':old_revision})[0],409)
        first=ticket();self.assertEqual((first['team'],first['status']),('मानव संसाधन','awaiting_approval'))
        self.assertEqual(agent.call('/api/records/'+first['id'],'PUT',{'status':'resolved','assignee':'agent'})[0],403)
        self.assertEqual(admin.call('/api/records/'+first['id'],'PUT',{'status':'resolved','assignee':'मानव संसाधन'})[0],409)
        self.assertEqual(admin.call('/api/approvals/'+first['id'],'POST',{'status':'approved','reason':'समीक्षा पूरी'})[0],204)
        second=ticket('2');self.assertEqual((second['team'],second['status']),('सेवा डेस्क','new'))
        duplicate=create(dict(draft,name='समान शर्त'));action(duplicate,'publish',409)
        wildcard=create(dict(draft,name='सामान्य सहायता',priority='',team='सेवा डेस्क',approval='no'));action(wildcard,'publish')
        self.assertEqual(ticket()['team'],'मानव संसाधन')  # exact priority beats wildcard
        updated=dict(draft,name='नई सहायता',team='सुरक्षा दल',approval='no',revision=row(fid)['revision'])
        self.assertEqual(admin.call(f'/api/flows/{fid}','PUT',updated)[0],200)
        self.assertEqual(admin.call(f'/api/flows/{fid}','PUT',updated)[0],409)
        self.assertEqual(ticket()['team'],'मानव संसाधन')  # editing cannot mutate live version
        action(fid,'publish')
        self.stop();self.start()
        admin=self.login('manager');agent=self.login('agent')
        latest=ticket();self.assertEqual((latest['team'],latest['status']),('सुरक्षा दल','new'))
        override=ticket(team='सेवा डेस्क');self.assertEqual(override['team'],'सेवा डेस्क')
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT version FROM record_flows WHERE record_id=?',(first['id'],)).fetchone()[0],1)
            self.assertEqual(db.execute('SELECT version FROM record_flows WHERE record_id=?',(latest['id'],)).fetchone()[0],2)
            self.assertEqual(db.execute('SELECT team FROM flow_versions WHERE flow_id=? AND version=1',(fid,)).fetchone()[0],'मानव संसाधन')
            self.assertGreater(db.execute('SELECT COUNT(*) FROM flow_audit WHERE flow_id=?',(fid,)).fetchone()[0],3)
        db.close()
        action(fid,'pause');action(wildcard,'pause')
        self.assertEqual(ticket()['team'],'सेवा डेस्क')
        self.assertEqual(admin.call('/api/records/'+first['id'])[1]['records'][0]['team'],'मानव संसाधन')
        self.assertEqual(admin.call('/api/flows/999999/publish','POST',{'revision':'1'})[0],404)
