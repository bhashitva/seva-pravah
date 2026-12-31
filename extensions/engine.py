"""Rule execution, isolated working copies, and transaction-bound operation plans."""
from copy import deepcopy
from dataclasses import dataclass
import json
import sqlite3
import time
import uuid
from .data import (CORE,CHILD,DataAccess,PlatformError,actor,columns,encoded,fail,quote,stamp,table_info,version)
from .runtime import VedicRuntime

class Shadow:
    """Copy on first access; mutations never reach the production connection."""
    def __init__(self,source,who):
        self.source=source;self.who=who;self.loaded=set();self.bytes=0
        self.db=sqlite3.connect(':memory:',isolation_level=None,check_same_thread=False);self.db.row_factory=sqlite3.Row
        names=CORE|{r[0] for r in source.execute('SELECT name FROM ext_tables')}|{'ext_meta','ext_tables','ext_columns','ext_runs','ext_jobs'}
        for name in sorted(names):
            row=source.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?",(name,)).fetchone()
            if row:self.db.execute(row[0])
        for table in ['ext_meta','ext_tables','ext_columns']:
            rows=source.execute('SELECT * FROM '+quote(table)).fetchall()
            if rows:self.db.executemany('INSERT INTO '+quote(table)+' VALUES ('+','.join('?' for _ in rows[0])+')',rows)
        self.access=DataAccess(self.db,who,source,ensure=self.ensure)

    def ensure(self,table):
        if table in self.loaded:return
        table_info(self.source,table);self.loaded.add(table)
        if table in CHILD or table=='records':
            if table!='records':self.ensure('records')
            if table!='record_teams':self.ensure('record_teams')
        policy=DataAccess(self.source,self.who);scope,params=policy.scope(table)
        rows=self.source.execute('SELECT * FROM '+quote(table)+' WHERE '+scope+' LIMIT 10001',params).fetchall()
        if len(rows)>10000:fail('Per-script working set limit exceeded; archive older data before enabling this rule')
        self.bytes+=sum(len(encoded(dict(r)).encode()) for r in rows)
        if self.bytes>8*1024*1024:fail('Per-script working set exceeds 8 MiB')
        if rows:self.db.executemany('INSERT INTO '+quote(table)+' VALUES ('+','.join('?' for _ in rows[0])+')',rows)

    def overlay(self,table,current):
        if not current or not current.get('id'):return
        self.ensure(table);cols=columns(self.db,table)
        old=self.db.execute('SELECT * FROM '+quote(table)+' WHERE id=?',(current['id'],)).fetchone()
        values=dict(old) if old else {}
        values.update({k:v for k,v in current.items() if k in cols})
        names=list(values)
        self.db.execute('INSERT OR REPLACE INTO '+quote(table)+' ('+','.join(quote(n) for n in names)+') VALUES ('+','.join('?' for _ in names)+')',list(values.values()))
        if table=='records' and 'team' in current:
            self.db.execute('INSERT OR REPLACE INTO record_teams(record_id,team) VALUES (?,?)',(current['id'],current['team']))

    def apply(self,operations):
        for op in operations:
            if op['table'] in CORE or op['table'].startswith('u_'):self.ensure(op['table'])
            if self.db.execute(op['sql'],op['params']).rowcount!=int(op['expected']):fail('Working copy conflict',409)
    def close(self):self.db.close()

def active_rules(db,table=None,operation=None,timing=None,mode=None,target=None):
    result=[]
    rows=db.execute('SELECT v.definition,v.version FROM ext_rules r JOIN ext_versions v ON v.rule_id=r.id AND v.version=r.active_version WHERE r.enabled=1')
    for row in rows:
        rule=json.loads(row['definition']);rule['version']=row['version']
        if all(value is None or rule[key]==value for key,value in [('table',table),('operation',operation),('timing',timing),('mode',mode),('target',target)]):result.append(rule)
    return sorted(result,key=lambda r:(r['sequence'],r['id']))

@dataclass
class Execution:
    rule:dict
    runtime:VedicRuntime
    current:dict
    previous:object

class RuleEngine:
    def __init__(self,db,who,access=None,metadata=None,deadline=None):
        self.db=db;self.metadata=metadata or db;self.who=who;self.access=access or DataAccess(db,who)
        self.deadline=deadline or time.monotonic()+3;self.depth=0;self.async_depth=0;self.messages=[];self.runs=[];self.abort_message=None
    def check(self):
        actor(self.access.policy_db,self.who)
        if time.monotonic()>self.deadline:fail('Operation script deadline exceeded')
    def host(self,op,args):
        self.check()
        if not isinstance(args,list):fail('Invalid host arguments')
        if op=='abort':
            self.abort_message=str(args[0] if args else 'Operation cancelled')[:1000]
            fail(self.abort_message)
        if op=='message':
            if not args or not isinstance(args[0],str):fail('A message is required')
            if len(self.messages)>=16:fail('Message limit exceeded')
            self.messages.append({'text':args[0][:2000],'level':args[1] if len(args)>1 and args[1] in ['info','warning','error'] else 'info'});return None
        if op=='query':
            if not 1<=len(args)<=4:fail('query(table, conditions, limit, columns)')
            return self.access.query(args[0],args[1] if len(args)>1 else [],args[2] if len(args)>2 else 50,args[3] if len(args)>3 else None)
        if op not in ['insert','update','delete']:fail('Unknown host capability',403)
        if len(args)!={'insert':2,'update':3,'delete':2}[op]:fail('Invalid mutation arguments')
        return self.data(op,*args)

    def context(self,table,operation,timing):
        user=actor(self.access.policy_db,self.who)
        return {'table':table,'operation':operation,'timing':timing,'user':{k:user[k] for k in ['username','display_name','role','team']},'permissions':user['permissions']}

    def start(self,rule,current,previous=None,debug=False,breakpoints=None):
        self.check();self.abort_message=None
        runtime=VedicRuntime(self.host)
        context=self.context(rule['table'],rule['operation'],rule['timing'])
        if rule.get('workflow'):context['workflow']=rule['workflow']
        try:result=runtime.invoke('start',{'source':rule['source'],'current':current,'previous':previous,'context':context,'debug':debug,'breakpoints':breakpoints or []})
        except BaseException:runtime.close();raise
        return Execution(rule,runtime,deepcopy(current),deepcopy(previous)),result

    def evaluate(self,rule,current,previous):
        execution,result=self.start(rule,current,previous)
        execution.runtime.close()
        result['messages']=deepcopy(self.messages)
        self.runs.append({'rule_id':rule['id'],'version':rule['version'],'table':rule['table'],'record_id':current.get('id'),'state':result['state'],'details':result})
        if result['state']!='completed':
            if self.abort_message:raise PlatformError(self.abort_message,422,'BUSINESS_RULE')
            raise PlatformError('Rule failed: '+rule['name'],422,'RULE_ERROR')
        output=result.get('snapshot',{}).get('current')
        if not isinstance(output,dict):fail('The current record must remain an object')
        return output

    def rules(self,table,operation,timing,current,previous):
        self.depth+=1
        try:
            if self.depth>3:fail('Business rule recursion limit exceeded')
            rules=active_rules(self.metadata,table,operation,timing,'sync','server')
            if len(rules)>16:fail('At most 16 synchronous rules may match an operation')
            for rule in rules:
                original=deepcopy(current);output=self.evaluate(rule,current,previous)
                if timing=='after' and output!=original:fail('After-rule current is read-only; use CRUD capabilities')
                current=output
            return current
        finally:self.depth-=1

    def enqueue(self,table,operation,current,previous):
        matches=active_rules(self.metadata,table,operation,'after','async','server')
        if len(matches)>16:fail('At most 16 asynchronous rules may match an operation')
        if matches and self.async_depth>=3:fail('Asynchronous rule chain limit exceeded')
        for rule in matches:
            self.enqueue_rule(rule,table,operation,current,previous)

    def enqueue_rule(self,rule,table,operation,current,previous):
        if self.async_depth>=3:fail('Asynchronous rule chain limit exceeded')
        queued=self.metadata.execute("SELECT count(*) FROM ext_jobs WHERE state IN ('pending','running')").fetchone()[0]
        if self.db is not self.metadata:queued+=self.db.execute("SELECT count(*) FROM ext_jobs WHERE state IN ('pending','running')").fetchone()[0]
        if queued>=1000:fail('Background queue capacity reached')
        payload={'table':table,'operation':operation,'current':current,'previous':previous,'async_depth':self.async_depth+1}
        if rule.get('workflow'):payload['workflow']=rule['workflow']
        payload=encoded(payload)
        if len(payload.encode())>131072:fail('Async context limit exceeded')
        now=stamp();identity=str(uuid.uuid4())
        self.access.execute('INSERT INTO ext_jobs(id,rule_id,version,actor,payload,available,created) VALUES (?,?,?,?,?,?,?)',[identity,rule['id'],rule['version'],self.who,payload,now,now],1)
        return identity

    def data(self,op,table,*args):
        self.check();info=table_info(self.db,table)
        if not info['custom'] and op in ['insert','delete']:
            if op=='insert':return self.access.insert(table,args[0])
            return self.access.mutate(table,args[0],delete=True)
        if op=='insert':
            values=self.access.values(table,args[0]);current=self.rules(table,'create','before',values,None)
            result=self.access.insert(table,[[k,v] for k,v in current.items()]);self.rules(table,'create','after',result,None);self.enqueue(table,'create',result,None);return result
        where=args[0]
        if not where:fail('A matching condition is required for writes')
        rows=self.access.query(table,where,1001,None,True)
        if len(rows)>1000:fail('Mutation limit exceeded')
        values={} if op=='delete' else self.access.values(table,args[1])
        for row in rows:
            operation='delete' if op=='delete' else 'update'
            current=deepcopy(row);current.update(values)
            output=self.rules(table,operation,'before',current,row)
            if op=='delete':self.access.mutate(table,[['id','=',row['id']]],delete=True);after=row
            else:
                writable={name for name,col in columns(self.db,table).items() if col['writable']}
                if any(k not in writable and v!=row.get(k) for k,v in output.items()):fail('System fields cannot be changed by a rule')
                patch=[[k,v] for k,v in output.items() if k in writable and v!=row.get(k)]
                if patch:self.access.mutate(table,[['id','=',row['id']]],patch)
                after=self.access.query(table,[['id','=',row['id']]],1)[0]
            self.rules(table,operation,'after',after,row);self.enqueue(table,operation,after,row)
        return len(rows)

    def persist_runs(self,table,current):
        for run in self.runs:
            record_id=run['record_id'] or (current.get('id','') if current and run['table']==table else '')
            self.access.execute('INSERT INTO ext_runs(id,rule_id,version,actor,table_name,record_id,state,details,created) VALUES (?,?,?,?,?,?,?,?,?)',[str(uuid.uuid4()),run['rule_id'],run['version'],self.who,run['table'],str(record_id),run['state'],encoded(run['details']),stamp()],1)
