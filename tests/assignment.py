"""Verify scoped assignee rosters and assignment writes through Bhash HTTP APIs."""
import unittest
from urllib.parse import quote
import record_access as access


class Assignment(unittest.TestCase):
    setUpClass=access.RecordAccess.__dict__['setUpClass']
    start=access.RecordAccess.__dict__['start']
    tearDownClass=access.RecordAccess.__dict__['tearDownClass']
    login=access.RecordAccess.login
    account=access.RecordAccess.account
    ticket=access.RecordAccess.ticket
    visible=access.RecordAccess.visible

    def test_team_assignment_and_live_membership(self):
        admin=self.login('manager'); agent=self.login('agent')
        for account in [self.account('ध्रुव','agent','सेवा डेस्क'),
                        self.account('other','agent','मानव संसाधन'),
                        self.account('inactive','agent','सेवा डेस्क',active=False),
                        self.account('regular','viewer','सेवा डेस्क'),
                        self.account('unassigned','agent'),
                        self.account('readonly','agent','सेवा डेस्क')]:
            self.assertEqual(admin.call('/api/users','POST',account)[0],201)
        readonly=self.account('readonly','agent','सेवा डेस्क'); readonly['permissions']=[]
        self.assertEqual(admin.call('/api/users/readonly','PUT',readonly)[0],204)
        regular=self.login('regular'); unassigned=self.login('unassigned')
        limited=self.login('readonly')
        rid=self.ticket(regular,'अपना टिकट')
        pending=self.ticket(admin,'स्वीकृति लंबित','change')
        hr=self.ticket(admin,'अन्य टीम','hr')
        own_other=self.ticket(agent,'अपना मानव संसाधन टिकट','hr')

        roster=self.visible(agent)[1]['team_members']
        self.assertEqual({m['username'] for m in roster},{'agent','ध्रुव'})
        self.assertTrue(all(set(m)=={'username','display_name','team'} for m in roster))
        self.assertTrue(all(m['team']=='सेवा डेस्क' for m in roster))
        self.assertEqual(self.visible(regular)[1]['team_members'],[])
        self.assertEqual(self.visible(unassigned)[1]['team_members'],[])
        self.assertEqual(self.visible(limited)[1]['team_members'],[])
        self.assertEqual({m['username'] for m in self.visible(admin)[1]['team_members']},{'agent','ध्रुव','other'})

        def assign(client,ident,target,previous='सेवा डेस्क',**extra):
            return client.call('/api/records/'+ident+'/assignee','POST',dict(assignee=target,previous_assignee=previous,**extra))[0]
        self.assertEqual(assign(regular,rid,'agent'),403)
        self.assertEqual(assign(unassigned,rid,'agent'),404)
        self.assertEqual(assign(limited,rid,'agent'),403)
        self.assertEqual(assign(agent,hr,'other'),404)
        self.assertEqual(assign(agent,own_other,'other','मानव संसाधन'),403)
        self.assertEqual(assign(agent,'99999999','agent'),404)
        self.assertEqual(agent.call('/api/records/'+rid+'/assignee','POST',dict(assignee='agent',previous_assignee='सेवा डेस्क'),csrf=False)[0],403)
        for invalid in ['other','inactive','regular','readonly','unassigned','manager','missing','',"agent' OR 1=1 --"]:
            self.assertEqual(assign(agent,rid,invalid),422,invalid)
        self.assertEqual(assign(agent,rid,'agent',status='closed'),422)
        self.assertEqual(assign(agent,rid,'agent',team='मानव संसाधन'),422)

        self.assertEqual(assign(agent,rid,'agent'),204)
        self.assertEqual(assign(agent,rid,'ध्रुव'),409)  # stale previous assignee
        self.assertEqual(assign(agent,rid,'ध्रुव','agent'),204)
        detail=self.visible(agent,'/api/records/'+rid)[1]
        row=detail['records'][0]
        self.assertEqual((row['assignee'],row['status'],row['team'],row['creator']),('ध्रुव','new','सेवा डेस्क','regular'))
        events=[a for a in detail['audit'] if a['action'].startswith('प्रतिनिधि बदला:')]
        self.assertEqual(len(events),2)
        self.assertEqual(events[0]['actor'],'agent')
        self.assertIn('agent → ध्रुव',events[0]['action'])
        self.assertEqual(assign(agent,rid,'ध्रुव','ध्रुव'),204)
        self.assertEqual(len(self.visible(agent,'/api/records/'+rid)[1]['audit']),len(detail['audit']))
        # Assignment allocates pending work without approving or changing its status.
        self.assertEqual(assign(agent,pending,'agent'),204)
        detail=self.visible(agent,'/api/records/'+pending)[1]
        self.assertEqual(detail['records'][0]['status'],'awaiting_approval')
        self.assertEqual(detail['approvals'][0]['status'],'pending')
        self.assertEqual(agent.call('/api/records/'+rid,'PUT',dict(status='in_progress',assignee='other'))[0],422)
        self.assertEqual(agent.call('/api/records/'+rid,'PUT',dict(status='in_progress',assignee='agent'))[0],204)
        self.assertEqual(agent.call('/api/records/'+rid,'PUT',dict(status='resolved',assignee='agent'))[0],204)
        self.assertEqual(agent.call('/api/records/'+rid,'PUT',dict(status='closed',assignee='agent'))[0],204)
        self.assertEqual(assign(agent,rid,'ध्रुव','agent'),409)

        # A previously loaded roster confers no authority after a team or account change.
        self.assertEqual(admin.call('/api/users/'+quote('ध्रुव'),'PUT',self.account('ध्रुव','agent','मानव संसाधन'))[0],204)
        self.assertEqual(assign(agent,pending,'ध्रुव','agent'),422)
        self.assertEqual(assign(admin,hr,'ध्रुव','मानव संसाधन'),204)
        self.assertEqual(assign(admin,hr,'agent','ध्रुव'),422)
        self.assertEqual(admin.call('/api/records/'+pending+'/team','POST',{'team':'मानव संसाधन'})[0],204)
        self.assertEqual(assign(agent,pending,'agent','agent'),404)
        self.assertEqual(admin.call('/api/users/agent','PUT',self.account('agent','agent','मानव संसाधन'))[0],204)
        # Revoked sessions fail the mutation's CSRF guard before authentication.
        self.assertEqual(assign(agent,hr,'other','ध्रुव'),403)
        self.assertEqual(agent.call('/api/data')[0],401)


if __name__=='__main__':
    unittest.main(verbosity=2)
