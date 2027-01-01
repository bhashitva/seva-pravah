"""Saved workflow examples and fresh, transaction-protected publication replay."""
import hashlib
import json
import time
import uuid
from .data import PlatformError,actor,columns,convert,encoded,fail,stamp
from .engine import Shadow,RuleEngine
from .workflow_simulation import Simulation


def initialize(db):
    db.executescript('''
    CREATE TABLE IF NOT EXISTS flow_sim_cases(id TEXT PRIMARY KEY,flow_id INTEGER NOT NULL REFERENCES flows(id),name TEXT NOT NULL,definition TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,author TEXT NOT NULL,updated TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS flow_sim_cases_flow ON flow_sim_cases(flow_id);
    CREATE TABLE IF NOT EXISTS flow_sim_results(case_id TEXT PRIMARY KEY REFERENCES flow_sim_cases(id) ON DELETE CASCADE,case_revision INTEGER NOT NULL,model_hash TEXT NOT NULL,passed INTEGER NOT NULL,details TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL);
    ''')


def draft(db,identity):
    row=db.execute('SELECT * FROM flows WHERE id=?',(identity,)).fetchone()
    if not row:fail('Workflow not found',404)
    result={k:row[k] for k in ['name','kind','priority','team','approval']};result['branches']=[]
    for path in db.execute('SELECT * FROM flow_paths WHERE flow_id=? AND version=0 ORDER BY position',(identity,)):
        p={'name':path['name'],'field':path['condition_field'],'value':path['condition_value'],'team':path['team'],
           'steps':[dict(r) for r in db.execute('SELECT name,COALESCE(team,\'\') AS team FROM flow_path_steps WHERE flow_id=? AND version=0 AND path_position=? ORDER BY position',(identity,path['position']))],
           'scripts':[dict(r) for r in db.execute('SELECT name,CAST(after_step AS TEXT) AS after_step,mode,source FROM flow_path_scripts WHERE flow_id=? AND version=0 AND path_position=? ORDER BY position',(identity,path['position']))]}
        if path['position']==0:result.update(steps=p['steps'],scripts=p['scripts'])
        else:result['branches'].append(p)
    return result,int(row['revision'])


def validate(db,who,body):
    name=body.get('name');sample=body.get('sample',{});actions=body.get('actions',[]);expected=body.get('expected');creator=body.get('creator') or who
    if not isinstance(name,str) or not 1<=len(name.strip())<=80:fail('A test case name is required')
    def principal(name):
        if not isinstance(name,str) or not 1<=len(name)<=80:fail('Select an active user')
        try:actor(db,name)
        except PlatformError:fail('Select an active user')
    principal(creator)
    if not isinstance(sample,dict) or len(encoded(sample).encode())>32768:fail('Sample ticket limit is 32 KiB')
    cols=columns(db,'records')
    for key,value in sample.items():
        if key not in cols or key in ['id','creator','_ext_revision','created','updated']:fail('Unknown or protected sample field: '+key)
        convert(value,cols[key])
    if not isinstance(actions,list) or len(actions)>32:fail('Test action limit is 32')
    normalized=[]
    for action in actions:
        if not isinstance(action,dict) or action.get('mode') not in ['approve','reject','background']:fail('Invalid saved simulation action')
        if action['mode']=='background':normalized.append({'mode':'background'});continue
        position=action.get('approval_position');reviewer=action.get('decision_actor') or who;reason=action.get('reason','')
        if type(position) is not int or not 1<=position<=5 or not isinstance(reason,str) or len(reason)>1000:fail('Invalid saved approval')
        principal(reviewer);normalized.append({'mode':action['mode'],'approval_position':position,'decision_actor':reviewer,'reason':reason})
    allowed={'outcome','state','path_position','path_name','current','approvals','scripts','jobs','logs_contains'}
    if not isinstance(expected,dict) or set(expected)-allowed or expected.get('outcome') not in ['passed','rejected','failed','no_match'] or len(encoded(expected).encode())>16384:fail('Expected outcome is required; expectation limit is 16 KiB')
    if 'state' in expected and expected['state'] not in ['completed','rejected','error','no_match']:fail('Expect a finished simulation state')
    if 'path_position' in expected and (type(expected['path_position']) is not int or not 0<=expected['path_position']<=8):fail('Invalid expected path')
    if 'path_name' in expected and (not isinstance(expected['path_name'],str) or len(expected['path_name'])>120):fail('Invalid expected path name')
    if 'current' in expected:
        if not isinstance(expected['current'],dict):fail('Expected ticket fields must be an object')
        for key,value in expected['current'].items():
            if key=='team':
                if not isinstance(value,str) or len(value)>120:fail('Invalid expected team')
            elif key not in cols or key in ['id','_ext_revision','created','updated']:fail('Invalid expected ticket field')
            else:convert(value,cols[key])
    states={'approvals':{'approved','rejected','skipped','waiting','pending'},'scripts':{'waiting','queued','succeeded','failed','skipped'},'jobs':{'queued','succeeded','failed'}}
    for key,choices in states.items():
        if key in expected and (not isinstance(expected[key],list) or len(expected[key])>8 or any(not isinstance(s,str) or s not in choices for s in expected[key])):fail('Invalid expected '+key)
    if 'logs_contains' in expected and (not isinstance(expected['logs_contains'],list) or len(expected['logs_contains'])>8 or any(not isinstance(s,str) or len(s)>500 for s in expected['logs_contains'])):fail('Invalid expected logs')
    return {'name':name.strip(),'sample':sample,'creator':creator,'actions':normalized,'expected':expected}


def observe(result,expected):
    value={'outcome':result['outcome'],'state':result['state'],'path_position':result['match'].get('path_position'),
           'path_name':result['match'].get('path_name'),'current':{k:(result.get('current') or {}).get(k) for k in expected.get('current',{})},
           'approvals':[s['status'] for s in (result.get('workflow') or {}).get('approval_steps',[])],
           'scripts':[s['state'] for s in result.get('steps',[])],'jobs':[j['state'] for j in result.get('jobs',[])]}
    differences=[]
    for key,wanted in expected.items():
        if key=='logs_contains':
            logs='\n'.join(str(log.get('message','')) for log in result.get('logs',[]))
            for text in wanted:
                if text not in logs:differences.append({'field':'logs_contains','expected':text,'actual':'not found'})
        elif key=='current':
            for field,entry in wanted.items():
                actual=value['current'][field]
                if actual!=entry or isinstance(actual,bool)!=isinstance(entry,bool):differences.append({'field':'current.'+field,'expected':entry,'actual':actual})
        elif value.get(key)!=wanted:differences.append({'field':key,'expected':wanted,'actual':value.get(key)})
    if result['state'] not in ['completed','rejected','error','no_match']:differences.append({'field':'state','expected':'finished simulation','actual':result['state']})
    return value,differences


def replay(db,who,workflow,case,deadline):
    shadow=None;simulation=None;started=time.monotonic()
    try:
        if started>=deadline:fail('Saved workflow test suite exceeded its time limit')
        actor(db,case['creator']);shadow=Shadow(db,who);shadow.access.who=case['creator']
        engine=RuleEngine(shadow.db,case['creator'],shadow.access,metadata=db,deadline=min(deadline,started+3))
        session={'owner':who,'source':db,'shadow':shadow,'engine':engine}
        simulation=Simulation(session,{'workflow':workflow,'current':case['sample']},interactive=False)
        for action in case['actions']:
            if time.monotonic()>engine.deadline:fail('Saved workflow test exceeded its time limit')
            simulation.resume(action)
        if time.monotonic()>engine.deadline:fail('Saved workflow test exceeded its time limit')
        actual,differences=observe(simulation.result(),case['expected'])
        return {'passed':not differences,'actual':actual,'differences':differences}
    except Exception as error:return {'passed':False,'actual':None,'differences':[{'field':'execution','expected':'valid replay','actual':str(error)[:1200]}]}
    finally:
        if simulation:simulation.close()
        if shadow:shadow.close()


def run(db,who,identity,deadline=None):
    workflow,revision=draft(db,identity);fingerprint=hashlib.sha256(encoded(workflow).encode()).hexdigest()
    cases=db.execute('SELECT * FROM flow_sim_cases WHERE flow_id=? ORDER BY id',(identity,)).fetchall()
    if not cases:fail('Save at least one simulation test case before publishing',409)
    deadline=deadline or time.monotonic()+6;results=[]
    for row in cases:
        case=json.loads(row['definition']);result=replay(db,who,workflow,case,deadline)
        results.append({'id':row['id'],'name':row['name'],'revision':row['revision'],**result})
    return {'passed':all(r['passed'] for r in results),'model_hash':fingerprint,'draft_revision':revision,'results':results}


def api(db,who,identity,action,method,body):
    actor(db,who,True);workflow,revision=draft(db,identity)
    if method=='GET':
        digest=hashlib.sha256(encoded(workflow).encode()).hexdigest();items=[]
        for r in db.execute('SELECT * FROM flow_sim_cases WHERE flow_id=? ORDER BY updated,id',(identity,)):
            result=db.execute('SELECT * FROM flow_sim_results WHERE case_id=?',(r['id'],)).fetchone()
            items.append({'id':r['id'],'revision':r['revision'],'updated':r['updated'],'author':r['author'],**json.loads(r['definition']),
                          'last_run':{'passed':bool(result['passed']),'stale':result['model_hash']!=digest or result['case_revision']!=r['revision'],'created':result['created'],'details':json.loads(result['details'])} if result else None})
        return {'cases':items,'draft_revision':revision,'model_hash':digest}
    if action=='run' and method=='POST':
        # Hold the writer so draft/cases/policies cannot change during the run or its receipt.
        db.execute('BEGIN IMMEDIATE')
        try:
            result=run(db,who,identity)
            for item in result['results']:db.execute('INSERT OR REPLACE INTO flow_sim_results VALUES (?,?,?,?,?,?,?)',(item['id'],item['revision'],result['model_hash'],int(item['passed']),encoded(item),who,stamp()))
            db.execute('COMMIT');return result
        except BaseException:db.execute('ROLLBACK');raise
    db.execute('BEGIN IMMEDIATE')
    try:
        old=db.execute('SELECT * FROM flow_sim_cases WHERE id=? AND flow_id=?',(action,identity)).fetchone() if action else None
        if action and not old:fail('Test case not found',404)
        if old and (type(body.get('revision')) is not int or body['revision']!=old['revision']):fail('Test case changed; reload it',409)
        if method=='DELETE':db.execute('DELETE FROM flow_sim_cases WHERE id=?',(action,));result={'deleted':True}
        else:
            case=validate(db,who,body)
            if old:
                db.execute('UPDATE flow_sim_cases SET name=?,definition=?,revision=revision+1,author=?,updated=? WHERE id=?',(case['name'],encoded(case),who,stamp(),action));db.execute('DELETE FROM flow_sim_results WHERE case_id=?',(action,));result={'id':action,'revision':old['revision']+1}
            else:
                if db.execute('SELECT count(*) FROM flow_sim_cases WHERE flow_id=?',(identity,)).fetchone()[0]>=8:fail('At most 8 saved tests per workflow')
                key=str(uuid.uuid4());db.execute('INSERT INTO flow_sim_cases VALUES (?,?,?,?,1,?,?)',(key,identity,case['name'],encoded(case),who,stamp()));result={'id':key,'revision':1}
        db.execute('COMMIT');return result
    except BaseException:db.execute('ROLLBACK');raise
