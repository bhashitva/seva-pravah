import sqlite3
import unittest
from extensions.data import DataAccess,PlatformError,define_column,define_table,initialize
from extensions.engine import RuleEngine,Shadow

class ExtensionData(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:',isolation_level=None);self.db.row_factory=sqlite3.Row
        self.db.executescript('''
        CREATE TABLE account_settings(username TEXT PRIMARY KEY,display_name TEXT,role TEXT,active INTEGER);
        CREATE TABLE account_teams(username TEXT,team TEXT);
        CREATE TABLE user_permissions(username TEXT,permission TEXT);
        CREATE TABLE records(id INTEGER PRIMARY KEY,title TEXT,creator TEXT);
        CREATE TABLE record_teams(record_id INTEGER,team TEXT);
        CREATE TABLE assets(id TEXT PRIMARY KEY,name TEXT);
        INSERT INTO account_settings VALUES ('admin','Admin','admin',1),('alice','Alice','viewer',1),('bob','Bob','viewer',1),('agent','Agent','agent',1);
        INSERT INTO user_permissions SELECT username,'records.write' FROM account_settings;
        INSERT INTO user_permissions VALUES ('admin','assets.manage'),('agent','assets.manage');
        INSERT INTO account_teams VALUES ('agent','Service');
        INSERT INTO records VALUES (1,'Alice case','alice'),(2,'Bob case','bob');
        INSERT INTO record_teams VALUES (1,'Service'),(2,'HR');
        ''')
        initialize(self.db)
        define_table(self.db,{'name':'u_orders','label':'Orders','access':'owner'},'admin')
        for name,kind in [('u_name','text'),('u_amount','integer'),('u_approved','boolean')]:define_column(self.db,{'table':'u_orders','name':name,'type':kind},'admin')
    def tearDown(self):self.db.close()
    def test_typed_crud_where_and_row_permissions(self):
        alice=DataAccess(self.db,'alice');bob=DataAccess(self.db,'bob')
        row=alice.insert('u_orders',[['u_name',"O'Brien"],['u_amount',12],['u_approved',True]])
        self.assertEqual(alice.query('u_orders',[['u_name','=',"O'Brien"]])[0]['u_amount'],12)
        self.assertIs(alice.query('u_orders')[0]['u_approved'],True)
        self.assertEqual(bob.query('u_orders'),[])
        self.assertEqual(bob.mutate('u_orders',[['id','=',row['id']]],[['u_amount',900]]),0)
        self.assertEqual(alice.mutate('u_orders',[['u_amount','>',10]],[['u_amount',15]]),1)
        self.assertEqual(alice.mutate('u_orders',[['id','=',row['id']]],delete=True),1)
        self.assertEqual(alice.query('u_orders'),[])
    def test_schema_and_protected_tables_and_columns(self):
        with self.assertRaises(PlatformError):define_table(self.db,{'name':'users'},'admin')
        with self.assertRaises(PlatformError):define_column(self.db,{'table':'records','name':'title','type':'text'},'admin')
        with self.assertRaises(PlatformError):define_column(self.db,{'table':'records','name':'u_test','type':'text'},'alice')
        with self.assertRaises(PlatformError):DataAccess(self.db,'admin').query('account_settings')
        define_column(self.db,{'table':'records','name':'u_score','type':'integer','default':0,'required':True},'admin')
        agent=DataAccess(self.db,'agent')
        self.assertEqual([r['id'] for r in agent.query('records')],[1])
        self.assertEqual(agent.mutate('records',[['id','=',1]],[['u_score',2]]),1)
        self.assertEqual(agent.mutate('records',[['id','=',2]],[['u_score',8]]),0)
        self.assertEqual(DataAccess(self.db,'alice').mutate('records',[['id','=',1]],[['u_score',8]]),0)
        with self.assertRaises(PlatformError):DataAccess(self.db,'alice').insert('records',[])
    def test_invalid_types_and_sql_fragments_are_rejected(self):
        data=DataAccess(self.db,'alice')
        for pairs in [[['u_amount','12']],[['u_amount',1.2]],[['u_approved',1]],[['created_by','bob']]]:
            with self.assertRaises(PlatformError):data.insert('u_orders',pairs)
        for where in [[['u_name;DROP TABLE records','=',1]],[['u_amount','OR 1=1',1]]]:
            with self.assertRaises(PlatformError):data.query('u_orders',where)
        with self.assertRaises(PlatformError):data.mutate('u_orders',[],[['u_amount',1]])
        self.assertEqual(self.db.execute('SELECT count(*) FROM records').fetchone()[0],2)
    def test_decimal_datetime_and_boolean_types(self):
        define_column(self.db,{'table':'u_orders','name':'u_price','type':'decimal'},'admin')
        define_column(self.db,{'table':'u_orders','name':'u_due','type':'datetime'},'admin')
        data=DataAccess(self.db,'alice')
        row=data.insert('u_orders',[['u_price',1.25],['u_due','2026-12-31T10:00:00+05:30'],['u_approved',False]])
        self.assertEqual(row['u_price'],1.25);self.assertEqual(row['u_due'],'2026-12-31T04:30:00Z');self.assertIs(row['u_approved'],False)
        for pairs in [[['u_price',float('inf')]],[['u_due','2026-12-31']],[['u_due','not a timestamp']]]:
            with self.assertRaises(PlatformError):data.insert('u_orders',pairs)
    def test_shadow_writes_never_commit_to_live_data(self):
        shadow=Shadow(self.db,'alice')
        try:
            engine=RuleEngine(shadow.db,'alice',shadow.access,metadata=self.db)
            row=engine.host('insert',['u_orders',[['u_name','Sandbox'],['u_amount',3]]])
            self.assertEqual(engine.host('query',['u_orders',[['id','=',row['id']]]])[0]['u_name'],'Sandbox')
            self.assertEqual(DataAccess(self.db,'alice').query('u_orders'),[])
            self.assertTrue(shadow.access.operations)
        finally:shadow.close()

if __name__=='__main__':unittest.main()
