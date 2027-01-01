"""Private capability service. Public requests must pass through Bhash authentication."""
from copy import deepcopy
from datetime import datetime,timedelta,timezone
import hashlib
import json
import re
import threading
import time
import uuid
from .data import (CORE,DataAccess,PlatformError,actor,bump,columns,connect,define_column,define_table,encoded,fail,initialize,quote,schema,stamp,table_info,version)
from .engine import RuleEngine,Shadow,active_rules
from .runtime import VedicRuntime
from .workflows import execute_steps,job_receipt
from . import workflow_debug
from .workflow_simulation import Simulation
from . import flow_cases

OPERATIONS={'create','update','delete','assign','team','comment','approve','load','change'}
FIELDS={'create':{'records':{'kind','title','description','priority','department','ci','team'},'assets':{'id','name','kind','owner','status'},'relations':{'source','target'}},'update':{'records':{'status','assignee'}},'assign':{'records':{'assignee'}},'team':{'records':{'team'}},'comment':{'records':{'text'}},'approve':{'records':{'status','reason'}}}

def record(db,who,table,identity):
    if identity in [None,'']:return {}
    access=DataAccess(db,who);scope,params=access.scope(table)
    row=db.execute('SELECT * FROM '+quote(table)+' WHERE id=? AND ('+scope+')',[identity]+params).fetchone()
    if not row:fail('Record not found',404)
    cols=columns(db,table)
    result={k:bool(v) if cols[k]['type']=='boolean' and v is not None else v for k,v in dict(row).items()}
    if table=='records':
        team=db.execute('SELECT team FROM record_teams WHERE record_id=?',(identity,)).fetchone();result['team']=team[0] if team else ''
    return result

def policy_stamp(user):return encoded({'role':user['role'],'team':user['team'],'permissions':sorted(user['permissions'])})

class Platform:
    def __init__(self,path):
        self.path=str(path);self.sessions={};self.session_lock=threading.Lock();self.stop=threading.Event()
    def bootstrap(self):
        db=connect(self.path)
        try:initialize(db);flow_cases.initialize(db)
        finally:db.close()
    def validation(self,source):
        if not isinstance(source,str) or len(source.encode())>65536:fail('Source limit is 64 KiB')
        runtime=VedicRuntime(lambda *_:fail('Validation cannot call host APIs'))
        try:return runtime.invoke('validate',{'source':source})
        finally:runtime.close()
    def validate_workflow(self,db,who,body):
        actor(db,who,True);scripts=body.get('scripts');deadline=time.monotonic()+6
        if not isinstance(scripts,list) or len(scripts)>16:fail('Workflow script limit exceeded')
        for step in scripts:
            if time.monotonic()>deadline:fail('Workflow validation deadline exceeded')
            source=step.get('source')
            if not isinstance(source,str) or not 1<=len(source.encode())<=8192:fail('Workflow source limit is 8 KiB per step')
            result=self.validation(source)
            if not result.get('valid'):fail('Invalid Vedic step '+str(step.get('name',''))+': '+encoded(result.get('logs',[]))[:1600])
        identity=body.get('flow_id');workflow,revision=flow_cases.draft(db,identity)
        if str(revision)!=str(body.get('revision')):fail('Workflow changed; reload it',409)
        tests=flow_cases.run(db,who,identity,deadline)
        if not tests['passed']:fail('Saved workflow tests failed: '+', '.join(r['name'] for r in tests['results'] if not r['passed']),409)
        return {'valid':True,'tests':tests}
    def definition(self,db,body,who,identity=None):
        result={k:body.get(k) for k in ['name','target','table','operation','timing','mode','source']}
        if not isinstance(result['name'],str) or not 1<=len(result['name'])<=120:fail('A rule name is required')
        if result['target'] not in ['server','client'] or result['operation'] not in OPERATIONS or result['timing'] not in ['before','after'] or result['mode'] not in ['sync','async']:fail('Invalid trigger definition')
        table_info(db,result['table'])
        if result['timing']=='before' and result['mode']!='sync':fail('Before hooks must be synchronous so they can veto the operation')
        if result['target']=='server' and result['operation'] in ['load','change']:fail('Load and field-change hooks run on the client')
        if result['operation'] in ['load','change'] and result['timing']!='after':fail('Load and change hooks run after the UI event')
        if not isinstance(result['source'],str) or not 1<=len(result['source'].encode())<=65536:fail('Source limit is 64 KiB')
        order=body.get('sequence',100)
        if type(order) is not int or not 0<=order<=1000:fail('Invalid execution order')
        result.update(id=identity or str(uuid.uuid4()),sequence=order)
        return result
    def save_rule(self,db,body,who,identity=None):
        actor(db,who,True);rule=self.definition(db,body,who,identity)
        if identity:
            row=db.execute('SELECT draft_revision FROM ext_rules WHERE id=?',(identity,)).fetchone()
            if not row:fail('Rule not found',404)
            if body.get('revision')!=row[0]:fail('Rule changed; refresh before saving',409)
            db.execute('UPDATE ext_rules SET name=?,target=?,table_name=?,operation=?,timing=?,mode=?,sequence=?,source=?,draft_revision=draft_revision+1,updated=? WHERE id=?',[rule[k] for k in ['name','target','table','operation','timing','mode','sequence','source']]+[stamp(),identity])
        else:
            if db.execute('SELECT count(*) FROM ext_rules').fetchone()[0]>=100:fail('Rule limit exceeded')
            db.execute('INSERT INTO ext_rules(id,name,target,table_name,operation,timing,mode,sequence,source,author,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?)',[rule[k] for k in ['id','name','target','table','operation','timing','mode','sequence','source']]+[who,stamp()])
        return self.rule(db,rule['id'])
    def rule(self,db,identity):
        row=db.execute('SELECT * FROM ext_rules WHERE id=?',(identity,)).fetchone()
        if not row:fail('Rule not found',404)
        result=dict(row);result['table']=result.pop('table_name');result['revision']=result.pop('draft_revision');result['enabled']=bool(result['enabled'])
        result['versions']=[dict(r) for r in db.execute('SELECT version,author,created FROM ext_versions WHERE rule_id=? ORDER BY version DESC',(identity,))]
        return result
    def publish(self,db,identity,body,who):
        actor(db,who,True);draft=self.rule(db,identity)
        if body.get('revision')!=draft['revision']:fail('Draft changed; refresh before publishing',409)
        rule=self.definition(db,draft,who,identity);checked=self.validation(rule['source'])
        if not checked.get('valid'):raise PlatformError('Vedic syntax error: '+encoded(checked['logs'])[:1600])
        number=db.execute('SELECT COALESCE(max(version),0)+1 FROM ext_versions WHERE rule_id=?',(identity,)).fetchone()[0]
        db.execute('INSERT INTO ext_versions VALUES (?,?,?,?,?)',(identity,number,encoded(rule),who,stamp()))
        db.execute('UPDATE ext_rules SET active_version=?,enabled=1 WHERE id=?',(number,identity));bump(db,'schema_version')
        return self.rule(db,identity)
    def action_rule(self,db,identity,action,body,who):
        actor(db,who,True);self.rule(db,identity)
        if action=='pause':
            db.execute('UPDATE ext_rules SET enabled=0 WHERE id=?',(identity,))
            db.execute("UPDATE ext_jobs SET state='cancelled',error='Rule paused' WHERE rule_id=? AND state='pending'",(identity,))
        elif action=='activate':
            chosen=body.get('version')
            if type(chosen)is not int or not db.execute('SELECT 1 FROM ext_versions WHERE rule_id=? AND version=?',(identity,chosen)).fetchone():fail('Version not found',404)
            db.execute('UPDATE ext_rules SET active_version=?,enabled=1 WHERE id=?',(chosen,identity))
        else:fail('Unknown rule action')
        bump(db,'schema_version');return self.rule(db,identity)

    def before(self,db,who,body):
        user=actor(db,who);table=body['table'];operation=body['operation'];data=deepcopy(body.get('input',{}))
        if table not in FIELDS.get(operation,{}):fail('Unsupported platform operation')
        previous=record(db,who,table,body.get('id')) if table in ['records','assets'] else {}
        current=deepcopy(previous);current.update({k:v for k,v in data.items() if k in FIELDS[operation][table]})
        if operation=='create' and table=='records':current['creator']=who
        custom=data.get('custom',{})
        if not isinstance(custom,dict):fail('Custom fields must be an object')
        known={k for k,c in columns(db,table).items() if c['custom']}
        if any(k not in known for k in custom):fail('Unknown custom field')
        DataAccess(db,who).values(table,[[k,v] for k,v in custom.items()])
        for key in known:
            if key not in current:current[key]=columns(db,table)[key]['default']
        current.update(custom)
        shadow=Shadow(db,who)
        try:
            engine=RuleEngine(shadow.db,who,shadow.access,metadata=db)
            client_ops=[]
            client_id=data.pop('_client_extension_run',None)
            if client_id:
                session=self.sessions.get(client_id)
                if not session or session.get('kind')!='client_operation' or session['owner']!=who or session['table']!=table or session['operation']!=operation:fail('Client operation expired; retry',409)
                if session['policy']!=policy_stamp(user) or session['schema_version']!=version(db,'schema_version') or session['data_revision']!=version(db,'data_revision'):fail('Permissions or data changed; retry the operation',409)
                if not session['lock'].acquire(False):fail('Client operation is busy',409)
                try:
                    client_ops=deepcopy(session['shadow'].access.operations);shadow.apply(client_ops);engine.runs.extend(deepcopy(session['engine'].runs))
                finally:
                    session['shadow'].close();session['source'].close()
                    with self.session_lock:self.sessions.pop(client_id,None)
                    session['lock'].release()
            result=engine.rules(table,operation,'before',current,previous or None)
            allowed=FIELDS[operation][table]|known
            for key in set(result)|set(current):
                if result.get(key)!=current.get(key) and key not in allowed:fail('Rule changed a protected workflow field: '+key)
            changed_input={k:result[k] for k in FIELDS[operation][table] if k in result and (k in data or result.get(k)!=current.get(k))}
            data.update(changed_input)
            if known:
                data['custom']={k:result[k] for k in known if k in result and (k in custom or result.get(k)!=current.get(k))}
                DataAccess(db,who).values(table,[[k,v] for k,v in data['custom'].items()])
            engine.persist_runs(table,current)
            plan={'schema_version':str(version(db,'schema_version')),'data_revision':str(version(db,'data_revision')),'operations':client_ops+shadow.access.operations,'input':data,'previous':previous,'current':result,'table':table,'operation':operation,'actor':who}
            if len(encoded(plan).encode())>2097152:fail('Operation plan limit exceeded')
            return plan
        except PlatformError as error:
            error.runs=engine.runs if 'engine' in locals() else [];raise
        finally:shadow.close()

    def after(self,db,who,body):
        plan=body['plan'];table=plan['table'];operation=plan['operation'];current=deepcopy(body.get('current') or plan['current'])
        if plan['actor']!=who:fail('Operation actor mismatch',403)
        if str(version(db,'schema_version'))!=plan['schema_version'] or str(version(db,'data_revision'))!=plan['data_revision']:fail('Schema or data changed; retry the operation',409)
        shadow=Shadow(db,who)
        try:
            shadow.apply(plan['operations']);shadow.overlay(table,current)
            if table in ['records','assets'] and current.get('id'):
                identity=int(current['id']) if table=='records' else current['id']
                row=shadow.db.execute('SELECT * FROM '+quote(table)+' WHERE id=?',(identity,)).fetchone()
                cols=columns(shadow.db,table);team=current.get('team')
                current={k:bool(v) if cols[k]['type']=='boolean' and v is not None else v for k,v in dict(row).items()}
                if table=='records':current['team']=team or ''
            engine=RuleEngine(shadow.db,who,shadow.access,metadata=db)
            if operation=='create' and table=='records':shadow.access.allow_current=current['id']
            custom=plan['input'].get('custom',{})
            if custom:
                current_team=current.get('team','')
                if not current.get('id'):fail('The record id is required for custom fields')
                identity=int(current['id']) if table=='records' else current['id']
                shadow.access.mutate(table,[['id','=',identity]],[[k,v] for k,v in custom.items()])
                current=shadow.access.query(table,[['id','=',identity]],1)[0]
                if table=='records':current['team']=current_team
            engine.rules(table,operation,'after',current,plan['previous'] or None)
            if table=='records':current=execute_steps(engine,body.get('workflow'),operation,plan['input'],current,plan['previous'] or None)
            engine.enqueue(table,operation,current,plan['previous'] or None);engine.persist_runs(table,current)
            return {'operations':shadow.access.operations,'messages':engine.messages}
        except PlatformError as error:
            error.runs=engine.runs if 'engine' in locals() else [];raise
        finally:shadow.close()

    def close_session(self,session):
        if session.get('simulation'):session['simulation'].close()
        execution=session.get('execution')
        if execution:execution.runtime.close();session['execution']=None
        session['shadow'].close();session['source'].close()
    def reap(self):
        with self.session_lock:
            for identity,session in list(self.sessions.items()):
                if time.monotonic()-session['touched']>(60 if session.get('kind')=='client_operation' else 600) and session['lock'].acquire(False):
                    self.close_session(session);del self.sessions[identity]
    def client_start(self,who,body):
        self.reap();source=connect(self.path);user=actor(source,who)
        table=body.get('table');operation=body.get('operation')
        if table not in FIELDS.get(operation,{}):source.close();fail('Invalid client operation')
        with self.session_lock:
            if sum(s.get('kind')=='client_operation' for s in self.sessions.values())>=4:source.close();fail('Client operation capacity reached',409)
            shadow=Shadow(source,who);identity=str(uuid.uuid4())
            self.sessions[identity]={'kind':'client_operation','owner':who,'source':source,'shadow':shadow,'engine':RuleEngine(shadow.db,who,shadow.access,metadata=source),'table':table,'operation':operation,'policy':policy_stamp(user),'schema_version':version(source,'schema_version'),'data_revision':version(source,'data_revision'),'touched':time.monotonic(),'lock':threading.Lock()}
        return {'id':identity}
    def client_action(self,who,identity,action,body):
        self.reap();session=self.sessions.get(identity)
        if not session or session.get('kind')!='client_operation' or session['owner']!=who:fail('Client operation expired',404)
        user=actor(session['source'],who)
        if session['policy']!=policy_stamp(user):fail('Permissions changed; retry',409)
        if not session['lock'].acquire(False):fail('Client operation is busy',409)
        try:
            if action=='stop':
                session['shadow'].close();session['source'].close()
                with self.session_lock:self.sessions.pop(identity,None)
                return {'state':'stopped'}
            if action!='data':fail('Invalid client operation action')
            session['touched']=time.monotonic();engine=session['engine'];engine.deadline=time.monotonic()+3
            return {'value':engine.host(body['op'],body.get('args',[])),'messages':engine.messages}
        finally:session['lock'].release()
    def debug_start(self,who,body):
        self.reap();source=connect(self.path);actor(source,who,True)
        shadow=None
        try:
            with self.session_lock:
                if sum(s.get('kind')!='client_operation' for s in self.sessions.values())>=2 or any(s['owner']==who and s.get('kind')!='client_operation' for s in self.sessions.values()):source.close();fail('Close the existing debugger before starting another',409)
                target=body.get('target','server');run_as=body.get('as_user') or who
                if ('workflow_step' in body or 'workflow' in body) and (body.get('record_id') or target!='server' or body.get('table','records')!='records'):fail('Workflow debugging requires a server-side ticket sample')
                if 'workflow_step' in body and 'workflow' in body:fail('Choose one workflow debug mode')
                actor(source,run_as);table=body.get('table','records');table_info(source,table)
                current=record(source,run_as,table,body.get('record_id')) if body.get('record_id') else body.get('current',{})
                if not isinstance(current,dict):source.close();fail('Debug context must be an object')
                shadow=Shadow(source,who if 'workflow' in body else run_as)
                if 'workflow' in body:shadow.access=DataAccess(shadow.db,run_as,source,ensure=shadow.ensure)
                engine=RuleEngine(shadow.db,run_as,shadow.access,metadata=source)
                identity=str(uuid.uuid4());rule={'id':'debug','version':0,'name':'Debug','source':body.get('source',''),'table':table,'operation':body.get('operation','create'),'timing':body.get('timing','before')}
                session={'owner':who,'source':source,'shadow':shadow,'engine':engine,'target':target,'touched':time.monotonic(),'lock':threading.Lock()}
                if 'workflow' in body:
                    session['kind']='workflow'
                    simulation=Simulation(session,body);self.sessions[identity]=session
                    return {'id':identity,'target':'server','result':simulation.result()}
                if 'workflow_step' in body:
                    rule,current=workflow_debug.prepare(shadow,run_as,body)
                    session.update(kind='workflow_step',original=deepcopy(current))
                if target=='server':
                    execution,result=engine.start(rule,current,body.get('previous'),True,body.get('breakpoints',[]));session['execution']=execution
                    if session.get('kind')=='workflow_step':result=workflow_debug.snapshot(session,result)
                    if result['state']!='paused':execution.runtime.close();session['execution']=None
                elif target=='client':
                    if not isinstance(rule['source'],str) or len(rule['source'].encode())>65536:shadow.close();source.close();fail('Source limit exceeded')
                    result={'request':{'source':rule['source'],'current':current,'previous':body.get('previous'),'context':engine.context(table,rule['operation'],rule['timing']),'debug':True,'breakpoints':body.get('breakpoints',[])}}
                else:shadow.close();source.close();fail('Invalid debugger target')
                self.sessions[identity]=session
                return {'id':identity,'target':target,'result':result}
        except BaseException:
            if 'session' in locals() and session.get('simulation'):session['simulation'].close()
            if shadow is not None:
                try:shadow.close()
                except Exception:pass
            source.close();raise
    def debug_action(self,who,identity,action,body):
        self.reap();session=self.sessions.get(identity)
        if not session or session.get('kind')=='client_operation' or session['owner']!=who:fail('Debug session not found',404)
        actor(session['source'],who,True)
        if not session['lock'].acquire(False):fail('Debugger is busy',409)
        try:
            session['touched']=time.monotonic();engine=session['engine'];engine.deadline=time.monotonic()+3
            if action=='stop':
                self.close_session(session)
                with self.session_lock:self.sessions.pop(identity,None)
                return {'state':'stopped'}
            if action=='data' and session['target']=='client':return {'value':engine.host(body['op'],body.get('args',[]))}
            if action!='resume' or session['target']!='server':fail('Invalid debugger action')
            if session.get('simulation'):
                simulation=session['simulation']
                try:result=simulation.resume(body)
                except Exception as error:
                    if not simulation.checkpoint:raise
                    simulation.close();simulation.rollback();simulation.state='error'
                    simulation.trace.append({'level':'error','message':str(error)[:2000]})
                    simulation.event('transition_rolled_back');result=simulation.result()
                return {'id':identity,'target':'server','result':result}
            execution=session.get('execution')
            if not execution:fail('Debugger execution already finished',409)
            actor(session['source'],engine.who)
            if session.get('kind')=='workflow_step':
                workflow_debug.breakpoints(body,len(execution.rule['source'].splitlines()))
                if body.get('mode') not in ['step','over','out','continue']:fail('Invalid workflow debug command')
            try:result=execution.runtime.invoke('resume',body)
            except BaseException:execution.runtime.close();session['execution']=None;raise
            if session.get('kind')=='workflow_step':result=workflow_debug.snapshot(session,result)
            if result['state']!='paused':execution.runtime.close();session['execution']=None
            return {'id':identity,'target':'server','result':result,'messages':engine.messages}
        finally:session['lock'].release()

    def api(self,db,who,method,path,body):
        parts=path.strip('/').split('/')[2:]
        if not parts:fail('Extension endpoint not found',404)
        resource=parts[0];identity=parts[1] if len(parts)>1 else None;action=parts[2] if len(parts)>2 else None
        if resource=='flow-tests':
            if len(parts)>3 or not identity or method not in (['POST'] if action=='run' else ['PUT','DELETE'] if action else ['GET','POST']):fail('Method not allowed',405)
            return flow_cases.api(db,who,identity,action,method,body)
        allowed={'schema':['GET'],'runs':['GET'],'validate':['POST'],'data':['POST'],'client':['POST'],'debug':['POST'],'tables':['POST'],'columns':['POST'],'jobs':['POST'] if action else ['GET'],'rules':['POST'] if action else ['GET','PUT'] if identity else ['GET','POST']}
        if len(parts)>3 or method not in allowed.get(resource,[]):fail('Method not allowed',405)
        if resource=='client':
            if identity=='start':return self.client_start(who,body)
            if identity:return self.client_action(who,identity,action or 'stop',body)
            actor(db,who);table=body.get('table');table_info(db,table)
            return {'rules':active_rules(db,table,body.get('operation'),body.get('timing'),None,'client')}
        if resource=='data':
            if body.get('debug_session'):return self.debug_action(who,body['debug_session'],'data',body)
            if body.get('client_operation'):return self.client_action(who,body['client_operation'],'data',body)
            return self.api_data(db,who,body)
        actor(db,who,True)
        if resource=='schema':return schema(db)
        if resource=='validate':return self.validation(body.get('source'))
        if resource=='debug':return self.debug_action(who,identity,action or 'resume',body) if identity else self.debug_start(who,body)
        if resource=='rules' and method=='GET':return self.rule(db,identity) if identity else {'rules':[self.rule(db,r[0]) for r in db.execute('SELECT id FROM ext_rules ORDER BY updated DESC')]}
        if resource=='runs':return {'runs':[dict(r) for r in db.execute('SELECT * FROM ext_runs ORDER BY created DESC LIMIT 100')]}
        if resource=='jobs' and method=='GET':return {'jobs':[dict(r) for r in db.execute('SELECT id,rule_id,version,actor,state,attempts,available,error,created FROM ext_jobs ORDER BY created DESC LIMIT 100')]}
        db.execute('BEGIN IMMEDIATE')
        try:
            if resource=='tables':result=define_table(db,body,who)
            elif resource=='columns':result=define_column(db,body,who)
            elif resource=='rules' and action=='publish':result=self.publish(db,identity,body,who)
            elif resource=='rules' and action:result=self.action_rule(db,identity,action,body,who)
            elif resource=='rules':result=self.save_rule(db,body,who,identity)
            elif resource=='jobs' and action=='retry':
                row=db.execute('SELECT * FROM ext_jobs WHERE id=?',(identity,)).fetchone()
                if not row or row['state'] not in ['failed','cancelled']:fail('Only failed or cancelled jobs may be retried',409)
                actor(db,row['actor']);db.execute("UPDATE ext_jobs SET state='pending',attempts=0,error=NULL,available=? WHERE id=?",(stamp(),identity));job_receipt(db,row,'queued');result={'id':identity}
            else:fail('Extension endpoint not found',404)
            db.execute('COMMIT');return result
        except BaseException:db.execute('ROLLBACK');raise

    def api_data(self,db,who,body):
        actor(db,who);op=body.get('op');args=body.get('args',[])
        if op not in ['query','insert','update','delete']:fail('Invalid data operation')
        if op=='query':return {'value':RuleEngine(db,who).host(op,args)}
        request_id=body.get('request_id')
        if not isinstance(request_id,str) or not re.fullmatch(r'[A-Za-z0-9_-]{8,100}',request_id):fail('A mutation request id is required')
        digest=hashlib.sha256(encoded({'op':op,'args':args}).encode()).hexdigest()
        db.execute('BEGIN IMMEDIATE');engine=None
        try:
            previous=db.execute('SELECT digest,result FROM ext_requests WHERE actor=? AND request_id=?',(who,request_id)).fetchone()
            if previous:
                if previous['digest']!=digest:fail('Request id already used with different content',409)
                db.execute('ROLLBACK');return json.loads(previous['result'])
            engine=RuleEngine(db,who);result={'value':engine.host(op,args),'messages':engine.messages}
            table=args[0];engine.persist_runs(table,{})
            db.execute('INSERT INTO ext_requests VALUES (?,?,?,?,?)',(who,request_id,digest,encoded(result),stamp()));bump(db)
            db.execute('COMMIT');return result
        except BaseException as error:
            if db.in_transaction:db.execute('ROLLBACK')
            if isinstance(error,PlatformError) and engine:error.runs=engine.runs
            raise
