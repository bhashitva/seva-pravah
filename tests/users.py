"""Real HTTP tests for account administration and permission enforcement."""
import json
import sqlite3
import unittest
from urllib.parse import quote

import integration as fixture
from integration import Client


class UserManagement(unittest.TestCase):
    setUpClass = classmethod(fixture.WorkflowIntegration.setUpClass.__func__)
    start = classmethod(fixture.WorkflowIntegration.start.__func__)
    tearDownClass = classmethod(fixture.WorkflowIntegration.tearDownClass.__func__)
    login = fixture.WorkflowIntegration.login

    def account(self, username, role='viewer', permissions=None, active=True):
        return {'username':username, 'display_name':'परीक्षण '+username, 'role':role,
                'permissions':permissions or [], 'active':active, 'password':self.password,
                'team':'सेवा डेस्क' if role in ['agent','approver','asset_manager'] else ''}

    def test_accounts_permissions_and_session_revocation(self):
        admin=self.login('manager')
        agent=self.login('agent')
        self.assertEqual(Client(self.origin).call('/api/users')[0],401)
        for path,method,body in [('/api/users','GET',None),('/api/users','POST',self.account('forbidden')),
                                 ('/api/users/manager','PUT',self.account('manager','admin')),
                                 ('/api/users/manager/password','POST',{'password':self.password})]:
            self.assertEqual(agent.call(path,method,body)[0],403)
        self.assertEqual(admin.call('/api/users','POST',self.account('no-csrf'),csrf=False)[0],403)
        users=admin.call('/api/users')[1]['users']
        self.assertEqual(len(users),2)
        self.assertEqual(next(u for u in users if u['username']=='agent')['role'],'agent')
        self.assertEqual(agent.call('/api/data')[1]['permissions'],['records.write'])
        for invalid in [dict(self.account('bad'),role='superuser'),
                        dict(self.account('bad'),permissions=['unknown']),
                        dict(self.account('bad'),permissions=['users.manage']),
                        dict(self.account('bad'),active='true'),
                        dict(self.account('bad'),password='short'),
                        self.account('bad/name')]:
            self.assertEqual(admin.call('/api/users','POST',invalid)[0],422)

        unicode_name='लीला'
        uri='/api/users/'+quote(unicode_name,safe='')
        self.assertEqual(admin.call('/api/users','POST',self.account(unicode_name))[0],201)
        self.assertEqual(admin.call('/api/users','POST',self.account(unicode_name))[0],409)
        viewer=self.login(unicode_name)
        record={'kind':'incident','title':'अनुमति जाँच','description':'परीक्षण','department':'आईटी','priority':'3','ci':''}
        self.assertEqual(viewer.call('/api/data')[0],200)
        self.assertEqual(viewer.call('/api/records','POST',record)[0],403)
        self.assertEqual(viewer.call('/api/assets','POST',{})[0],403)
        self.assertEqual(viewer.call('/api/approvals/1','POST',{})[0],403)

        updated=self.account(unicode_name,'agent',['records.write'])
        self.assertEqual(admin.call(uri,'PUT',updated)[0],204)
        self.assertEqual(viewer.call('/api/data')[0],401)
        editor=self.login(unicode_name)
        self.assertEqual(editor.call('/api/records','POST',record)[0],201)
        self.assertEqual(admin.call(uri,'PUT',self.account(unicode_name))[0],204)
        self.assertEqual(editor.call('/api/records','POST',record)[0],403)
        self.assertEqual(self.login(unicode_name).call('/api/records','POST',record)[0],403)

        self.assertEqual(admin.call('/api/users','POST',self.account('approver','approver',['approvals.manage']))[0],201)
        approver=self.login('approver')
        change=admin.call('/api/records','POST',dict(record,kind='change'))[1]['id']
        self.assertEqual(approver.call('/api/approvals/'+change,'POST',{'status':'approved','reason':'समीक्षा पूरी'})[0],204)
        self.assertEqual(approver.call('/api/records','POST',record)[0],403)
        self.assertEqual(admin.call('/api/users','POST',self.account('assets','asset_manager',['assets.manage']))[0],201)
        asset_user=self.login('assets')
        self.assertEqual(asset_user.call('/api/assets','POST',{'id':'CI-1','name':'सर्वर','kind':'सर्वर','owner':'आईटी','status':'सक्रिय'})[0],201)
        self.assertEqual(asset_user.call('/api/approvals/'+change,'POST',{'status':'approved','reason':'परीक्षण'})[0],403)

        # Restart between independent scenarios instead of exceeding the deliberate
        # five-login-per-account rate limit in the production authentication library.
        self.process.terminate(); self.process.wait(timeout=15); self.log.close(); self.start()
        admin=self.login('manager')
        active=self.login(unicode_name)
        self.assertEqual(admin.call(uri,'PUT',self.account(unicode_name,active=False))[0],204)
        self.assertEqual(active.call('/api/data')[0],401)
        denied=Client(self.origin)
        denied.call('/session')
        self.assertEqual(denied.call('/login','POST',{'username':unicode_name,'password':self.password})[0],401)
        self.assertEqual(admin.call(uri,'PUT',self.account(unicode_name))[0],204)
        old_session=self.login(unicode_name)
        new_password=self.password+'-new'
        self.assertEqual(admin.call(uri+'/password','POST',{'password':'tiny'})[0],422)
        self.assertEqual(admin.call(uri+'/password','POST',{'password':new_password})[0],204)
        self.assertEqual(old_session.call('/api/data')[0],401)
        denied=Client(self.origin); denied.call('/session')
        self.assertEqual(denied.call('/login','POST',{'username':unicode_name,'password':self.password})[0],401)
        self.assertEqual(denied.call('/login','POST',{'username':unicode_name,'password':new_password})[0],200)

        self.assertEqual(admin.call('/api/users/manager','PUT',self.account('manager','viewer'))[0],409)
        self.assertEqual(admin.call('/api/users/manager','PUT',self.account('manager','admin',active=False))[0],409)
        self.assertEqual(admin.call('/api/users/missing','PUT',self.account('missing'))[0],404)
        self.assertEqual(admin.call('/api/users','POST',self.account('second-admin','admin'))[0],201)
        second=self.login('second-admin')
        self.assertTrue(second.call('/api/data')[1]['admin'])
        self.assertEqual(admin.call('/api/users/second-admin','PUT',self.account('second-admin','viewer'))[0],204)
        self.assertEqual(second.call('/api/users')[0],401)
        self.assertEqual(self.login('second-admin').call('/api/users')[0],403)
        # Even an admin's own profile change revokes its session.
        self.assertEqual(admin.call('/api/users/manager','PUT',self.account('manager','admin'))[0],204)
        self.assertEqual(admin.call('/api/users')[0],401)
        admin=self.login('manager')
        result=admin.call('/api/users')[1]
        serialized=json.dumps(result)
        self.assertNotIn(self.password,serialized)
        self.assertNotIn('password_hash',serialized)
        self.assertGreater(len(result['audit']),8)

        # Re-run the additive migration on restart; removed permissions stay removed.
        self.process.terminate(); self.process.wait(timeout=15); self.log.close(); self.start()
        result=self.login('manager').call('/api/users')[1]
        retained=next(u for u in result['users'] if u['username']==unicode_name)
        self.assertEqual(retained['role'],'viewer')
        self.assertEqual(retained['permissions'],[])
        fresh=Client(self.origin); fresh.call('/session')
        self.assertEqual(fresh.call('/login','POST',{'username':unicode_name,'password':new_password})[0],200)
        self.assertEqual(fresh.call('/api/records','POST',record)[0],403)
        with sqlite3.connect(self.db) as connection:
            self.assertEqual(connection.execute('PRAGMA integrity_check').fetchone()[0],'ok')
        connection.close()


if __name__=='__main__':
    unittest.main(verbosity=2)
