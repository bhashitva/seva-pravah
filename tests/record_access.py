"""Verify ticket ownership/team isolation through real compiled Bhash HTTP APIs."""
import json
import sqlite3
import unittest

import integration as fixture
from integration import Client


class RecordAccess(unittest.TestCase):
    setUpClass = classmethod(fixture.WorkflowIntegration.setUpClass.__func__)
    start = classmethod(fixture.WorkflowIntegration.start.__func__)
    tearDownClass = classmethod(fixture.WorkflowIntegration.tearDownClass.__func__)
    login = fixture.WorkflowIntegration.login

    def account(self, username, role='viewer', team='', permissions=None, active=True):
        return {'username':username,'display_name':username,'role':role,'team':team,
                'permissions':permissions or ['records.write'],'active':active,'password':self.password}

    def ticket(self, client, title, kind='incident', **extra):
        payload={'kind':kind,'title':title,'description':title+' विवरण','department':'आईटी','priority':'3','ci':''}
        payload.update(extra)
        code,result=client.call('/api/records','POST',payload)
        self.assertEqual(code,201,result)
        return result['id']

    def visible(self, client, path='/api/data'):
        code,result=client.call(path)
        self.assertEqual(code,200,result)
        return {r['id'] for r in result['records']},result

    def test_ownership_teams_and_all_related_data(self):
        admin=self.login('manager')
        service=self.login('agent')
        for account in [self.account('alice',team='सेवा डेस्क',permissions=['records.write','approvals.manage']),
                        self.account('bob'),self.account('hr-agent','agent','मानव संसाधन',['records.write','approvals.manage']),
                        self.account('security-agent','approver','सुरक्षा दल',['records.write','approvals.manage']),
                        self.account('unassigned','agent')]:
            self.assertEqual(admin.call('/api/users','POST',account)[0],201)
        alice=self.login('alice'); bob=self.login('bob'); hr=self.login('hr-agent')
        security=self.login('security-agent'); unassigned=self.login('unassigned')
        alice_id=self.ticket(alice,'एलिस का निजी टिकट',creator='bob')
        bob_id=self.ticket(bob,'BOB-PRIVATE-MARKER')
        hr_id=self.ticket(admin,'HR-PRIVATE-MARKER','hr')
        security_id=self.ticket(admin,'SECURITY-PRIVATE-MARKER','security')
        service_change=self.ticket(admin,'SERVICE-CHANGE-PRIVATE','change')
        own_other_team=self.ticket(service,'एजेंट का सुरक्षा अनुरोध','security')
        for rid,text in [(bob_id,'BOB-COMMENT-SECRET'),(hr_id,'HR-COMMENT-SECRET'),
                         (security_id,'SECURITY-COMMENT-SECRET')]:
            self.assertEqual(admin.call('/api/comments/'+rid,'POST',{'text':text})[0],201)

        ids,payload=self.visible(alice)
        self.assertEqual(ids,{alice_id})
        self.assertEqual(payload['records'][0]['creator'],'alice')
        # A regular account's team field and broad action grants do not confer
        # service-role visibility or permission to approve its own ticket.
        self.assertNotIn('BOB-PRIVATE',json.dumps(payload))
        self.assertNotIn('HR-PRIVATE',json.dumps(payload))
        self.assertNotIn('SECURITY-PRIVATE',json.dumps(payload))
        self.assertEqual({a['record_id'] for a in payload['audit']},{alice_id})
        self.assertEqual(payload['comments'],[])
        self.assertEqual(payload['approvals'],[])
        self.assertEqual(self.visible(bob)[0],{bob_id})
        self.assertEqual(self.visible(unassigned)[0],set())
        self.assertEqual(self.visible(service)[0],{alice_id,bob_id,service_change,own_other_team})
        self.assertEqual(self.visible(hr)[0],{hr_id})
        self.assertEqual(self.visible(security)[0],{security_id,own_other_team})
        expected={alice_id,bob_id,hr_id,security_id,service_change,own_other_team}
        self.assertEqual(self.visible(admin)[0],expected)

        for rid in [bob_id,hr_id,security_id,service_change,'9999999']:
            self.assertEqual(alice.call('/api/records/'+rid)[0],404)
            self.assertEqual(alice.call('/api/records/'+rid,'PUT',{'status':'resolved','assignee':'alice'})[0],404)
            self.assertEqual(alice.call('/api/comments/'+rid,'POST',{'text':'forbidden'})[0],404)
            self.assertEqual(alice.call('/api/approvals/'+rid,'POST',{'status':'approved','reason':'forbidden'})[0],404)
        self.assertEqual(self.visible(alice,'/api/data?admin=true&creator=bob&team=other')[0],{alice_id})
        self.assertEqual(alice.call('/api/records/'+alice_id,'PUT',{'status':'resolved','assignee':'alice'})[0],403)
        self.assertEqual(alice.call('/api/comments/'+alice_id,'POST',{'text':'अपनी टिप्पणी'})[0],201)
        self.assertEqual(service.call('/api/records/'+own_other_team,'PUT',{'status':'resolved','assignee':'agent'})[0],403)
        self.assertEqual(service.call('/api/records/'+hr_id,'PUT',{'status':'resolved','assignee':'agent'})[0],404)
        self.assertEqual(alice.call('/api/records/'+bob_id+'/team','POST',{'team':'सेवा डेस्क'})[0],403)
        self.assertEqual(service.call('/api/records/'+alice_id+'/team','POST',{'team':'मानव संसाधन'})[0],403)
        self.assertEqual(service.call('/api/teams','POST',{'name':'forbidden'})[0],403)
        forged={'kind':'incident','title':'forged','description':'x','department':'IT','priority':'3','ci':'','team':'सेवा डेस्क'}
        self.assertEqual(alice.call('/api/records','POST',forged)[0],403)
        self.assertEqual(service.call('/api/records/'+alice_id,'PUT',{'status':'in_progress','assignee':'agent','team':'मानव संसाधन'})[0],422)
        self.assertEqual(service.call('/api/records/'+alice_id,'PUT',{'status':'in_progress','assignee':'मानव संसाधन'})[0],422)
        self.assertEqual(self.visible(hr)[0],{hr_id})
        self.assertEqual(self.visible(service)[0],{alice_id,bob_id,service_change,own_other_team})
        detail=self.visible(service,'/api/records/'+alice_id)[1]
        self.assertEqual(len(detail['records']),1)
        for key in ['comments','audit','approvals']:
            self.assertTrue(all(row['record_id']==alice_id for row in detail[key]))

        self.assertEqual(admin.call('/api/records/'+alice_id+'/team','POST',{'team':'missing'})[0],422)
        self.assertEqual(admin.call('/api/records/'+alice_id+'/team','POST',{'team':'मानव संसाधन'})[0],204)
        self.assertEqual(service.call('/api/records/'+alice_id)[0],404)
        self.assertEqual(service.call('/api/comments/'+alice_id,'POST',{'text':'stale'})[0],404)
        self.assertEqual(hr.call('/api/records/'+alice_id)[0],200)
        self.assertEqual(hr.call('/api/records/'+alice_id,'PUT',{'status':'in_progress','assignee':'hr-agent'})[0],204)
        self.assertIn(alice_id,self.visible(alice)[0])
        service_payload=self.visible(service)[1]
        for key in ['comments','audit','approvals']:
            self.assertNotIn(alice_id,{row['record_id'] for row in service_payload[key]})

        hr_change=self.ticket(admin,'मानव संसाधन परिवर्तन','change',team='मानव संसाधन')
        self.assertEqual(hr.call('/api/approvals/'+service_change,'POST',{'status':'approved','reason':'wrong team'})[0],404)
        self.assertEqual(hr.call('/api/approvals/'+hr_change,'POST',{'status':'approved','reason':'टीम की समीक्षा पूरी'})[0],204)
        own_change=self.ticket(alice,'मेरा परिवर्तन','change')
        self.assertEqual(alice.call('/api/approvals/'+own_change,'POST',{'status':'approved','reason':'self approval'})[0],403)

        self.assertEqual(admin.call('/api/users/agent','PUT',self.account('agent','agent','मानव संसाधन'))[0],204)
        self.assertEqual(service.call('/api/data')[0],401)
        service=self.login('agent')
        self.assertEqual(service.call('/api/records/'+bob_id)[0],404)
        self.assertEqual(service.call('/api/records/'+hr_id)[0],200)
        self.assertEqual(admin.call('/api/users/agent','PUT',self.account('agent','agent'))[0],204)
        service=self.login('agent')
        self.assertEqual(self.visible(service)[0],{own_other_team})
        self.assertEqual(service.call('/api/records/'+own_other_team,'PUT',{'status':'resolved','assignee':'agent'})[0],403)
        self.assertEqual(service.call('/api/users/agent','PUT',self.account('agent','admin','सेवा डेस्क'))[0],403)

        self.assertEqual(admin.call('/api/teams','POST',{'name':'नई संचालन टीम'})[0],201)
        self.assertEqual(admin.call('/api/teams','POST',{'name':'नई संचालन टीम'})[0],409)
        self.assertEqual(admin.call('/api/users/unassigned','PUT',self.account('unassigned','agent','missing'))[0],422)
        self.assertEqual(admin.call('/api/users/unassigned','PUT',self.account('unassigned','agent','नई संचालन टीम'))[0],204)
        custom=self.ticket(admin,'नई टीम का टिकट',team='नई संचालन टीम')
        unassigned=self.login('unassigned')
        self.assertEqual(self.visible(unassigned)[0],{custom})

        # Simulate a record written by the previous release: migration records
        # its team once, but never guesses membership for a service account.
        with sqlite3.connect(self.db) as connection:
            cursor=connection.execute("INSERT INTO records(kind,title,description,priority,status,assignee,department,creator) VALUES ('incident','पुराना टिकट','x','3','new','पुरानी टीम','IT','alice')")
            legacy=str(cursor.lastrowid)
        connection.close()
        self.process.terminate();self.process.wait(timeout=15);self.log.close();self.start()
        service=self.login('agent')
        self.assertEqual(self.visible(service)[0],{own_other_team})
        self.assertEqual(self.visible(self.login('alice'))[0],{alice_id,own_change,legacy})
        detail=self.visible(self.login('manager'),'/api/records/'+legacy)[1]
        self.assertEqual(detail['records'][0]['team'],'पुरानी टीम')
        self.assertEqual(self.visible(self.login('unassigned'))[0],{custom})
        with sqlite3.connect(self.db) as connection:
            self.assertEqual(connection.execute('PRAGMA integrity_check').fetchone()[0],'ok')
        connection.close()


if __name__=='__main__':
    unittest.main(verbosity=2)
