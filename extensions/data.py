"""Typed schema and parameterized record access for Vedic host capabilities."""
from datetime import datetime,timezone
import json
import math
import re
import sqlite3
import uuid

IDENTIFIER=re.compile(r'^[a-z][a-z0-9_]{0,47}$')
CUSTOM=re.compile(r'^u_[a-z][a-z0-9_]{0,45}$')
TYPES={'text':'TEXT','integer':'INTEGER','decimal':'REAL','boolean':'INTEGER','datetime':'TEXT'}
CORE={'records','assets','comments','approvals','audit','record_teams','record_flows','record_flow_paths','record_approval_steps','record_flow_scripts','relations','teams'}
CHILD={'comments','approvals','audit','record_teams','record_flows','record_flow_paths','record_approval_steps','record_flow_scripts'}
SYSTEM={'id','created_by','team','created_at','updated_at','row_version','_ext_revision'}
ROLES={'viewer','agent','approver','asset_manager','admin'}

class PlatformError(Exception):
    def __init__(self,message,status=422,code='EXTENSION_ERROR'):
        super().__init__(message);self.status=status;self.code=code

def fail(message,status=422):raise PlatformError(message,status)
def quote(name):
    if not IDENTIFIER.fullmatch(name) and name!='_ext_revision':fail('Invalid identifier')
    return '"'+name+'"'
def encoded(value):return json.dumps(value,ensure_ascii=False,allow_nan=False,separators=(',',':'))
def stamp():return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')

def connect(path):
    db=sqlite3.connect(path,timeout=3,check_same_thread=False,isolation_level=None)
    db.row_factory=sqlite3.Row;db.execute('PRAGMA foreign_keys=ON');db.execute('PRAGMA journal_mode=WAL')
    return db

def initialize(db):
    db.executescript('''
    CREATE TABLE IF NOT EXISTS ext_meta(key TEXT PRIMARY KEY,value INTEGER NOT NULL);
    INSERT OR IGNORE INTO ext_meta VALUES ('schema_version',1),('data_revision',0),('guard',0);
    CREATE TABLE IF NOT EXISTS ext_tables(name TEXT PRIMARY KEY,label TEXT NOT NULL,access TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ext_columns(table_name TEXT NOT NULL,name TEXT NOT NULL,label TEXT NOT NULL,type TEXT NOT NULL,required INTEGER NOT NULL,default_json TEXT,PRIMARY KEY(table_name,name));
    CREATE TABLE IF NOT EXISTS ext_rules(id TEXT PRIMARY KEY,name TEXT NOT NULL,target TEXT NOT NULL,table_name TEXT NOT NULL,operation TEXT NOT NULL,timing TEXT NOT NULL,mode TEXT NOT NULL,sequence INTEGER NOT NULL,source TEXT NOT NULL,draft_revision INTEGER NOT NULL DEFAULT 1,active_version INTEGER,enabled INTEGER NOT NULL DEFAULT 0,author TEXT NOT NULL,updated TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ext_versions(rule_id TEXT NOT NULL,version INTEGER NOT NULL,definition TEXT NOT NULL,author TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(rule_id,version));
    CREATE TABLE IF NOT EXISTS ext_runs(id TEXT PRIMARY KEY,rule_id TEXT,version INTEGER,actor TEXT NOT NULL,table_name TEXT NOT NULL,record_id TEXT,state TEXT NOT NULL,details TEXT NOT NULL,created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ext_jobs(id TEXT PRIMARY KEY,rule_id TEXT NOT NULL,version INTEGER NOT NULL,actor TEXT NOT NULL,payload TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'pending',attempts INTEGER NOT NULL DEFAULT 0,available TEXT NOT NULL,lease TEXT,error TEXT,created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ext_requests(actor TEXT NOT NULL,request_id TEXT NOT NULL,digest TEXT NOT NULL,result TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(actor,request_id));
    CREATE INDEX IF NOT EXISTS ext_jobs_queue ON ext_jobs(state,available);
    CREATE INDEX IF NOT EXISTS ext_runs_actor ON ext_runs(actor,created);
    ''')
    for table in ['records','assets']:
        columns=[r['name'] for r in db.execute('PRAGMA table_info('+quote(table)+')')]
        if columns and '_ext_revision' not in columns:db.execute('ALTER TABLE '+quote(table)+' ADD COLUMN _ext_revision INTEGER NOT NULL DEFAULT 0')

def actor(db,name,admin=False):
    try:row=db.execute('SELECT username,display_name,role,active FROM account_settings WHERE username=?',(name,)).fetchone()
    except sqlite3.OperationalError:row=None
    if not row or not row['active']:fail('Active account required',401)
    result=dict(row)
    result['permissions']=[r[0] for r in db.execute('SELECT permission FROM user_permissions WHERE username=?',(name,))]
    membership=db.execute('SELECT team FROM account_teams WHERE username=?',(name,)).fetchone()
    result['team']=membership[0] if membership else ''
    if admin and result['role']!='admin':fail('Administrator access required',403)
    return result

def version(db,key):return db.execute('SELECT value FROM ext_meta WHERE key=?',(key,)).fetchone()[0]
def bump(db,key='data_revision'):db.execute('UPDATE ext_meta SET value=value+1 WHERE key=?',(key,))

def columns(db,table):
    metadata={r['name']:dict(r) for r in db.execute('SELECT * FROM ext_columns WHERE table_name=?',(table,))}
    result={}
    for row in db.execute('PRAGMA table_info('+quote(table)+')'):
        name=row['name'];info=metadata.get(name,{})
        sqltype=row['type'].upper();kind=info.get('type') or ('integer' if 'INT' in sqltype else 'decimal' if any(t in sqltype for t in ['REAL','FLOA','DOUB']) else 'text')
        result[name]={'name':name,'label':info.get('label',name),'type':kind,'sql_type':sqltype,'required':bool(info.get('required',row['notnull'])),'default':json.loads(info['default_json']) if info.get('default_json') is not None else None,'custom':name in metadata,'writable':name in metadata or (CUSTOM.fullmatch(table) is not None and name not in SYSTEM)}
    return result

def table_info(db,name,require_access=True):
    if not isinstance(name,str) or not IDENTIFIER.fullmatch(name):fail('Invalid table name')
    custom=db.execute('SELECT * FROM ext_tables WHERE name=?',(name,)).fetchone()
    exists=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(name,)).fetchone()
    if not exists:fail('Table not found',404)
    allowed=name in CORE or custom is not None
    if require_access and not allowed:fail('System table data is protected',403)
    return {'name':name,'label':custom['label'] if custom else name,'access':custom['access'] if custom else 'platform','custom':custom is not None,'readable':allowed,'extendable':custom is not None or name in ['records','assets'],'columns':list(columns(db,name).values())}

def schema(db):
    result=[]
    for row in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"):
        info=table_info(db,row['name'],False)
        result.append(info)
    return {'tables':result,'version':version(db,'schema_version'),'types':list(TYPES)}

def convert(value,column):
    kind=column['type']
    if value is None:
        if column['required']:fail('Required field: '+column['name'])
        return None
    if kind=='boolean':
        if type(value) is not bool:fail('Boolean required: '+column['name'])
        return int(value)
    if kind=='integer':
        if type(value) not in [int,float] or not math.isfinite(value) or int(value)!=value or abs(value)>9007199254740991:fail('Safe integer required: '+column['name'])
        return int(value)
    if kind=='decimal':
        if type(value) not in [int,float] or not math.isfinite(value):fail('Finite number required: '+column['name'])
        return float(value)
    if not isinstance(value,str) or len(value.encode())>8192:fail('Text limit exceeded: '+column['name'])
    if kind=='datetime':
        try:
            date=datetime.fromisoformat(value.replace('Z','+00:00'))
            if date.tzinfo is None:raise ValueError()
            return date.astimezone(timezone.utc).isoformat().replace('+00:00','Z')
        except ValueError:fail('Timestamp with timezone required: '+column['name'])
    return value

def define_table(db,body,who):
    actor(db,who,True);name=body.get('name','');label=body.get('label',name);access=body.get('access','owner')
    if not isinstance(name,str) or not CUSTOM.fullmatch(name):fail('Custom table names must start with u_')
    if not isinstance(label,str) or not 1<=len(label)<=120 or access not in ['owner','team','shared']:fail('Invalid table definition')
    if db.execute('SELECT count(*) FROM ext_tables').fetchone()[0]>=32:fail('Custom table limit exceeded')
    if db.execute('SELECT 1 FROM sqlite_master WHERE name=?',(name,)).fetchone():fail('Table already exists',409)
    db.execute('CREATE TABLE '+quote(name)+'''(id TEXT PRIMARY KEY,created_by TEXT NOT NULL,team TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,updated_at TEXT NOT NULL,row_version INTEGER NOT NULL DEFAULT 1)''')
    db.execute('INSERT INTO ext_tables VALUES (?,?,?)',(name,label,access));bump(db,'schema_version')
    return table_info(db,name)

def define_column(db,body,who):
    actor(db,who,True);table=body.get('table','');info=table_info(db,table)
    name=body.get('name','');kind=body.get('type');label=body.get('label',name);required=body.get('required',False);default=body.get('default')
    if not info['extendable'] or not isinstance(name,str) or not CUSTOM.fullmatch(name):fail('Only additive u_ columns are allowed')
    if kind not in TYPES or type(required) is not bool or not isinstance(label,str) or not 1<=len(label)<=120:fail('Invalid column definition')
    if name in columns(db,table):fail('Column already exists',409)
    if len(info['columns'])>=80:fail('Column limit exceeded')
    converted=convert(default,{'name':name,'type':kind,'required':required})
    if isinstance(converted,str) and '\0' in converted:fail('A column default cannot contain NUL')
    # DDL cannot bind DEFAULT; serialize only a previously validated scalar.
    literal='NULL' if converted is None else str(converted) if isinstance(converted,(int,float)) else "'"+converted.replace("'","''")+"'"
    db.execute('ALTER TABLE '+quote(table)+' ADD COLUMN '+quote(name)+' '+TYPES[kind]+(' NOT NULL' if required else '')+' DEFAULT '+literal)
    db.execute('INSERT INTO ext_columns VALUES (?,?,?,?,?,?)',(table,name,label,kind,int(required),encoded(default)));bump(db,'schema_version')
    return table_info(db,table)

class DataAccess:
    def __init__(self,db,who,policy_db=None,allow_current=None,ensure=None):
        self.db=db;self.policy_db=policy_db or db;self.who=who;self.operations=[];self.allow_current=allow_current
        self.user=actor(self.policy_db,who)
        self.ensure=ensure or (lambda table:None)
    def scope(self,table,write=False):
        user=actor(self.policy_db,self.who);self.user=user;info=table_info(self.db,table)
        if write:
            permission='assets.manage' if table=='assets' else 'records.write'
            if permission not in user['permissions']:fail('Write permission required',403)
        if user['role']=='admin':return '1',[]
        if info['custom']:
            if info['access']=='shared':return '1',[]
            if info['access']=='team':return '(created_by=? OR (team<>\'\' AND team=?))',[self.who,user['team']]
            return 'created_by=?',[self.who]
        if table=='records':
            if write:
                if self.allow_current is not None:return '(id=? AND creator=?)',[self.allow_current,self.who]
                if user['role'] not in ['agent','approver','asset_manager']:return '0',[]
                return 'id IN (SELECT record_id FROM record_teams WHERE team=?)',[user['team']]
            clause='creator=?';params=[self.who]
            if user['role'] in ['agent','approver','asset_manager']:
                clause+=' OR id IN (SELECT record_id FROM record_teams WHERE team=?)';params.append(user['team'])
            return '('+clause+')',params
        if table=='assets':return '1',[]
        if write:fail('Core table writes are protected',403)
        if table in CHILD:
            record_scope,params=self.scope('records')
            return 'record_id IN (SELECT id FROM records WHERE '+record_scope+')',params
        return '1',[]

    def condition(self,table,where,depth=0):
        if depth>4:fail('Condition nesting limit exceeded')
        cols=columns(self.db,table)
        if not isinstance(where,list) or len(where)>32:fail('Conditions must be a bounded list')
        if not where:return '1',[]
        if isinstance(where[0],str) and where[0] in ['and','or']:
            if len(where)!=2 or not isinstance(where[1],list):fail('Invalid condition group')
            groups=[self.condition(table,[part] if isinstance(part,list) and part and part[0] not in ['and','or'] else part,depth+1) for part in where[1]]
            if not groups:return '0',[]
            return '('+(' '+where[0].upper()+' ').join(sql for sql,_ in groups)+')',[p for _,values in groups for p in values]
        parts=[];params=[]
        for part in where:
            if not isinstance(part,list) or len(part)!=3:fail('Use [column,operator,value] conditions')
            field,op,value=part
            if not isinstance(field,str) or not isinstance(op,str) or field not in cols or field=='_ext_revision':fail('Unknown or protected condition column')
            column=cols[field];name=quote(field)
            operators={'=':'=','eq':'=','!=':'<>','ne':'<>','<':'<','lt':'<','<=':'<=','lte':'<=','>':'>','gt':'>','>=':'>=','gte':'>='}
            if op in operators:
                if value is None:
                    if operators[op] not in ['=','<>']:fail('Invalid null comparison')
                    parts.append(name+(' IS NULL' if operators[op]=='=' else ' IS NOT NULL'))
                else:parts.append(name+operators[op]+'?');params.append(convert(value,{**column,'required':False}))
            elif op=='in':
                if not isinstance(value,list) or len(value)>32:fail('IN list limit exceeded')
                parts.append(name+' IN ('+','.join('?' for _ in value)+')' if value else '0')
                params.extend(convert(v,{**column,'required':False}) for v in value)
            elif op=='contains' and column['type']=='text':parts.append('instr('+name+',?)>0');params.append(convert(value,column))
            else:fail('Unsupported condition operator')
        return '('+' AND '.join(parts)+')',params

    def query(self,table,where=None,limit=50,projection=None,write=False):
        self.ensure(table)
        info=table_info(self.db,table);cols=columns(self.db,table)
        if type(limit) not in [int,float] or int(limit)!=limit or not 1<=limit<=1001:fail('Invalid row limit')
        if not write and limit>100:fail('Query limit is 100 rows')
        names=projection or [c for c in cols if c!='_ext_revision']
        if not isinstance(names,list) or not 1<=len(names)<=80 or any(n not in cols for n in names):fail('Invalid projection')
        scope,params=self.scope(table,write);condition,values=self.condition(table,where or [])
        rows=self.db.execute('SELECT '+','.join(quote(n) for n in names)+' FROM '+quote(table)+' WHERE ('+scope+') AND ('+condition+') LIMIT ?',params+values+[int(limit)]).fetchall()
        result=[{n:bool(r[n]) if cols[n]['type']=='boolean' and r[n] is not None else r[n] for n in names} for r in rows]
        if len(encoded(result).encode())>196608:fail('Query response limit exceeded; use a smaller limit or projection')
        return result

    def values(self,table,pairs):
        if not isinstance(pairs,list) or len(pairs)>64:fail('Values must be [column,value] pairs')
        cols=columns(self.db,table);values={}
        for pair in pairs:
            if not isinstance(pair,list) or len(pair)!=2:fail('Invalid field pair')
            name,value=pair
            if not isinstance(name,str) or name not in cols or not cols[name]['writable'] or name in values:fail('Unknown, protected, or duplicate field')
            values[name]=convert(value,cols[name])
        return values

    def execute(self,sql,params,expected):
        changed=self.db.execute(sql,params).rowcount
        if changed!=expected:fail('Data changed; refresh and retry',409)
        target=re.match(r'(?:INSERT INTO|UPDATE|DELETE FROM)\s+"?([a-z_][a-z0-9_]*)',sql).group(1)
        self.operations.append({'table':target,'sql':sql,'params':[None if p is None else str(int(p)) if isinstance(p,bool) else str(p) for p in params],'expected':str(expected)})

    def insert(self,table,pairs):
        self.ensure(table)
        info=table_info(self.db,table)
        if not info['custom']:fail('Create core records through the platform workflow API',403)
        self.scope(table,True);values=self.values(table,pairs);now=stamp()
        if self.db.execute('SELECT count(*) FROM '+quote(table)).fetchone()[0]>=50000:fail('Table row limit exceeded')
        values.update(id=str(uuid.uuid4()),created_by=self.who,team=self.user['team'],created_at=now,updated_at=now,row_version=1)
        for name,col in columns(self.db,table).items():
            if name not in values and col['custom'] and col['required'] and col['default'] is None:fail('Required field: '+name)
        names=list(values);casts=['CAST(? AS '+TYPES.get(columns(self.db,table)[n]['type'],'TEXT')+')' for n in names]
        self.execute('INSERT INTO '+quote(table)+' ('+','.join(quote(n) for n in names)+') VALUES ('+','.join(casts)+')',list(values.values()),1)
        return self.query(table,[['id','=',values['id']]],1)[0]

    def mutate(self,table,where,pairs=None,delete=False):
        self.ensure(table)
        info=table_info(self.db,table)
        if not where:fail('A matching condition is required for writes')
        if delete and not info['custom']:fail('Core record deletion is protected',403)
        if not info['custom'] and table not in ['records','assets']:fail('Core table writes are protected',403)
        values={} if delete else self.values(table,pairs)
        if not delete and not values:fail('At least one writable field is required')
        revision='row_version' if info['custom'] else '_ext_revision'
        rows=self.query(table,where,1001,['id',revision],True)
        if len(rows)>1000:fail('Mutation limit is 1000 rows')
        cols=columns(self.db,table)
        for row in rows:
            params=list(values.values());assignments=[quote(n)+'=CAST(? AS '+TYPES[cols[n]['type']]+')' for n in values]
            if not delete:
                assignments.append(quote(revision)+'='+quote(revision)+'+1')
                if info['custom']:assignments.append('updated_at=?');params.append(stamp())
            sql=('DELETE FROM '+quote(table) if delete else 'UPDATE '+quote(table)+' SET '+','.join(assignments))+' WHERE id=? AND '+quote(revision)+'=?'
            self.execute(sql,params+[row['id'],row[revision]],1)
        return len(rows)
