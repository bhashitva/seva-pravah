"""Interactive draft workflows. Every transition and background job stays in memory."""
from copy import deepcopy
from .data import actor, encoded, fail, stamp
from .workflows import current_record, definition
from . import workflow_debug


def model(db,value):
    if not isinstance(value,dict) or len(encoded(value).encode())>160000:fail('Invalid workflow sample definition')
    value=deepcopy(value)
    def text(item,key,maximum,empty=False):
        s=item.get(key,'')
        if not isinstance(s,str) or len(s)>maximum or not empty and not s.strip():fail('Invalid workflow '+key)
        return s
    def team(name):
        if not isinstance(name,str) or not db.execute('SELECT 1 FROM teams WHERE name=?',(name,)).fetchone():fail('Workflow team not found')
    text(value,'name',120,True);team(value.get('team'))
    if value.get('kind') not in ['incident','problem','change','request','hr','security','customer','procurement'] or value.get('priority','') not in ['','1','2','3','4']:fail('Invalid workflow condition')
    branches=value.get('branches',[])
    if not isinstance(branches,list) or len(branches)>8:fail('Workflow branch limit exceeded')
    value['branches']=branches;total=0;seen=set()
    for index,path in enumerate([value,*branches]):
        if not isinstance(path,dict):fail('Invalid workflow path')
        if index:
            text(path,'name',80);team(path.get('team'));field=path.get('field');match=text(path,'value',80)
            if field not in ['priority','department'] or field=='priority' and match not in ['1','2','3','4']:fail('Invalid branch condition')
            if (field,match) in seen:fail('Duplicate branch condition')
            seen.add((field,match))
        steps=path.get('steps',[]);scripts=path.get('scripts',[])
        if not isinstance(steps,list) or len(steps)>5 or not isinstance(scripts,list) or len(scripts)>8:fail('Workflow step limit exceeded')
        if value['kind'] in ['change','procurement'] and not steps:fail('This workflow requires approvals on every path')
        for step in steps:
            if not isinstance(step,dict):fail('Invalid approval step')
            text(step,'name',80)
            if step.get('team'):team(step['team'])
        for position,script in enumerate(scripts):
            if not isinstance(script,dict):fail('Invalid Vedic step')
            text(script,'name',80);source=text(script,'source',8192)
            boundary=script.get('after_step')
            if not isinstance(boundary,str) or boundary not in [str(i) for i in range(len(steps)+1)] or script.get('mode') not in ['sync','async'] or len(source.encode())>8192:fail('Invalid Vedic step placement, mode or source')
            script.update(position=position,after_step=int(boundary));total+=1
        path.update(steps=steps,scripts=scripts)
    if total>16:fail('Workflow script limit exceeded')
    if value.get('approval') not in ['yes','no'] or (value['approval']=='yes')!=bool(value['steps']):fail('Invalid main approval definition')
    return value


class Simulation:
    def __init__(self,session,body,interactive=True):
        session['simulation']=self;self.execution=None
        self.session=session;self.shadow=session['shadow'];self.engine=session['engine'];self.db=self.shadow.db;self.interactive=interactive;self.actions=[]
        self.model=model(session['source'],body.get('workflow'));self.creator=self.engine.who
        self.jobs=[];self.history=[];self.trace=[];self.execution=None;self.last={};self.state='ready';self.checkpoint=None;self.current=None;self.workflow=None;self.active=None;self.pending=[];self.previous=None
        sample=body.get('current',{})
        if not isinstance(sample,dict):fail('Workflow sample must be an object')
        sample={'kind':self.model['kind'],'priority':self.model.get('priority') or '3',**sample}
        self.match={'matched':False,'checks':[]}
        # Reuse the typed ticket builder, then reserve a transaction for creation.
        self.db.execute('SAVEPOINT sample_prepare')
        spec=dict(name='Sample',path_name='',path_position=0,position=0,after_step=0,mode='sync',work_team=self.model['team'],steps=[])
        _,typed=workflow_debug.prepare(self.shadow,self.creator,{'workflow_step':spec,'source':'वद(वर्तमान);','current':sample})
        self.db.execute('ROLLBACK TO sample_prepare');self.db.execute('RELEASE sample_prepare')
        # Rolled-back lazy loads must be loaded again when the simulation needs them.
        self.shadow.loaded.clear();self.shadow.bytes=0
        if typed['kind']!=self.model['kind'] or self.model.get('priority') and typed['priority']!=self.model['priority']:
            self.state='no_match';self.event('no_match');return
        selected=self.model;path_position=0
        for index,branch in enumerate(self.model['branches'],1):
            matched=typed.get(branch['field'])==branch['value']
            self.match['checks'].append({'position':index,'name':branch['name'],'field':branch['field'],'expected':branch['value'],'actual':typed.get(branch['field']),'matched':matched})
            if matched:selected=branch;path_position=index;break
        self.path=selected;self.scripts=sorted(selected['scripts'],key=lambda s:(s['after_step'],s['position']))
        self.match.update(matched=True,path_position=path_position,path_name=selected.get('name',''),work_team=selected['team'])
        if 'records.write' not in actor(session['source'],self.creator)['permissions']:fail('Write permission required',403)
        self.begin('create')
        spec.update(path_name=selected.get('name',''),path_position=path_position,work_team=selected['team'],steps=selected['steps'])
        rule,self.current=workflow_debug.prepare(self.shadow,self.creator,{'workflow_step':spec,'source':'वद(वर्तमान);','current':sample})
        self.workflow={k:v for k,v in rule['workflow'].items() if k not in ['step_position','step_name','after_step','mode']}
        for script in self.scripts:
            self.db.execute("INSERT INTO record_flow_scripts(record_id,position,name,after_step,mode,state) VALUES (-1,?,?,?,?,'waiting')",(script['position'],script['name'],script['after_step'],script['mode']))
        self.event('branch',**self.match);self.pending=[s for s in self.scripts if s['after_step']==0]
        self.drive(body.get('breakpoints',[]))

    def event(self,kind,**values):
        self.history.append({'event':kind,**deepcopy(values)})

    def begin(self,operation):
        self.engine.messages=[];self.engine.runs=[]
        self.checkpoint={'current':deepcopy(self.current),'workflow':deepcopy(self.workflow),'jobs':deepcopy(self.jobs),'effects':len(self.shadow.access.operations),'loaded':set(self.shadow.loaded),'bytes':self.shadow.bytes}
        self.db.execute('SAVEPOINT workflow_transition');self.operation=operation;self.previous=deepcopy(self.current)

    def rollback(self):
        self.db.execute('ROLLBACK TO workflow_transition');self.db.execute('RELEASE workflow_transition')
        self.current=self.checkpoint['current'];self.workflow=self.checkpoint['workflow'];self.jobs=self.checkpoint['jobs']
        self.shadow.loaded=self.checkpoint['loaded'];self.shadow.bytes=self.checkpoint['bytes']
        del self.shadow.access.operations[self.checkpoint['effects']:];self.engine.messages=[];self.engine.runs=[];self.checkpoint=None

    def refresh(self):
        if self.current is not None:
            team=self.db.execute('SELECT team FROM record_teams WHERE record_id=-1').fetchone()[0]
            self.current=current_record(self.engine,{'id':-1,'team':team})

    def receipt(self,script,state):
        self.db.execute('UPDATE record_flow_scripts SET state=? WHERE record_id=-1 AND position=?',(state,script['position']))

    def switch_actor(self,who,creation=False):
        actor(self.session['source'],who);self.engine.who=who;self.shadow.access.who=who
        self.shadow.access.allow_current=-1 if creation else None

    def start_script(self,script,current,workflow,operation,previous,points):
        workflow_debug.breakpoints({'breakpoints':points},len(script['source'].splitlines()))
        rule=definition(script,workflow,operation);self.active=deepcopy(script);self.session['original']=deepcopy(current)
        self.event('script_started',name=script['name'],position=script['position'],mode=script['mode'],actor=self.engine.who)
        self.engine.abort_message=None
        self.execution,result=self.engine.start(rule,current,previous,self.interactive,points)
        self.consume(result)

    def consume(self,result):
        result=workflow_debug.snapshot(self.session,result);self.last=result
        self.trace.extend(result.get('logs',[]));self.trace=self.trace[-128:]
        if result['state']=='paused':self.state='paused';return
        self.execution.runtime.close();self.execution=None
        script=self.active;self.event('script_finished',name=script['name'],position=script['position'],state=result['state'])
        if result['state']!='completed':
            asynchronous=self.operation=='background';job_index=self.running_job if asynchronous else None
            self.rollback()
            if asynchronous:
                self.jobs[job_index]['state']='failed';self.receipt(script,'failed');self.event('background_rolled_back',position=script['position'])
                self.state='ready';self.active=None;return
            self.event('transition_rolled_back',operation=self.operation);self.state='error';self.pending=[];return
        self.receipt(script,'succeeded')
        if self.operation=='background':
            self.jobs[self.running_job]['state']='succeeded';self.db.execute('RELEASE workflow_transition');self.checkpoint=None
        self.refresh();self.active=None;self.state='ready'

    def drive(self,points=None):
        while self.pending and not self.execution and self.state!='error':
            script=self.pending.pop(0);self.refresh()
            if script['mode']=='async':
                self.jobs.append({'script':deepcopy(script),'current':deepcopy(self.current),'workflow':deepcopy(self.workflow),'operation':self.operation,'previous':deepcopy(self.previous),'actor':self.engine.who,'state':'queued'})
                self.receipt(script,'queued');self.event('background_queued',position=script['position'],name=script['name']);continue
            self.start_script(script,self.current,self.workflow,self.operation,self.previous,points or []);points=[]
        if self.execution or self.state=='error':return
        if self.checkpoint:
            self.db.execute('RELEASE workflow_transition');self.checkpoint=None;self.event('transition_committed',operation=self.operation)
        self.refresh();pending=self.db.execute("SELECT * FROM record_approval_steps WHERE record_id=-1 AND status='pending'").fetchone()
        self.state='approval' if pending else 'background' if any(j['state']=='queued' for j in self.jobs) else 'rejected' if self.current and self.current['status']=='rejected' else 'completed'

    def decide(self,body):
        if self.state!='approval':fail('No approval is ready',409)
        step=self.db.execute("SELECT * FROM record_approval_steps WHERE record_id=-1 AND status='pending'").fetchone()
        if type(body.get('approval_position')) is not int or body['approval_position']!=step['position']:fail('Approval already advanced',409)
        who=body.get('decision_actor') or self.session['owner'];user=actor(self.session['source'],who)
        if 'approvals.manage' not in user['permissions'] or user['role']!='admin' and (user['role'] not in ['agent','approver','asset_manager'] or user['team']!=step['team']):fail('Approval permission required for this team',403)
        reason=body.get('reason','')
        if not isinstance(reason,str) or len(reason)>1000:fail('Invalid approval reason')
        self.switch_actor(who);self.begin('approve');status='approved' if body['mode']=='approve' else 'rejected'
        self.db.execute('UPDATE record_approval_steps SET status=?,reviewer=?,reason=?,decided=? WHERE record_id=-1 AND position=?',(status,who,reason,stamp(),step['position']))
        if status=='rejected':self.db.execute("UPDATE record_approval_steps SET status='skipped' WHERE record_id=-1 AND status='waiting'")
        next_step=self.db.execute("SELECT * FROM record_approval_steps WHERE record_id=-1 AND status='waiting' ORDER BY position LIMIT 1").fetchone() if status=='approved' else None
        if next_step:self.db.execute("UPDATE record_approval_steps SET status='pending' WHERE record_id=-1 AND position=?",(next_step['position'],))
        team=next_step['team'] if next_step else self.workflow['work_team'];record_status='awaiting_approval' if next_step else 'in_progress' if status=='approved' else 'rejected'
        self.db.execute('UPDATE record_teams SET team=? WHERE record_id=-1',(team,));self.db.execute('UPDATE records SET status=?,updated=? WHERE id=-1',(record_status,stamp()))
        self.db.execute('UPDATE approvals SET status=?,reviewer=?,reason=? WHERE record_id=-1',('pending' if next_step else status,who,reason))
        self.workflow['approval_steps']=[{k:str(r[k]) for k in ['position','name','team','status','reviewer','reason','decided']} for r in self.db.execute('SELECT * FROM record_approval_steps WHERE record_id=-1 ORDER BY position')]
        self.workflow['approval']=dict(self.db.execute('SELECT status,reviewer,reason FROM approvals WHERE record_id=-1').fetchone())
        self.workflow['approved_position']=str(step['position']) if status=='approved' else self.workflow['approved_position']
        self.event('approval',position=step['position'],state=status,actor=who,reason=reason)
        if status=='rejected':self.db.execute("UPDATE record_flow_scripts SET state='skipped' WHERE record_id=-1 AND state='waiting'");self.pending=[]
        else:self.pending=[s for s in self.scripts if s['after_step']==step['position']]
        self.state='ready';self.drive()

    def resume(self,body):
        mode=body.get('mode')
        if mode in ['approve','reject']:self.decide(body)
        elif mode=='background':
            if self.execution or self.checkpoint or self.state in ['error','no_match']:fail('Finish the current transition first',409)
            index=next((i for i,j in enumerate(self.jobs) if j['state']=='queued'),None)
            if index is None:fail('No background step is queued',409)
            job=self.jobs[index];self.switch_actor(job['actor'])
            self.running_job=index;self.begin('background')
            scope,params=self.shadow.access.scope('records')
            if not self.db.execute('SELECT 1 FROM records WHERE id=-1 AND ('+scope+')',params).fetchone():
                self.rollback();self.jobs[index]['state']='failed';self.receipt(job['script'],'failed');self.event('background_access_denied',position=job['script']['position']);self.drive();self.actions.append({'mode':'background'});return self.result()
            self.start_script(job['script'],job['current'],job['workflow'],job['operation'],job['previous'],[])
            if not self.execution:self.drive()
        elif mode in ['step','over','out','continue']:
            if not self.execution:fail('No Vedic step is paused',409)
            actor(self.session['source'],self.engine.who)
            workflow_debug.breakpoints(body,len(self.active['source'].splitlines()))
            result=self.execution.runtime.invoke('resume',body);self.consume(result)
            if not self.execution and self.state!='error':self.drive()
        else:fail('Invalid workflow simulation action')
        if mode in ['approve','reject']:self.actions.append({'mode':mode,'approval_position':body['approval_position'],'decision_actor':body.get('decision_actor') or self.session['owner'],'reason':body.get('reason','')})
        elif mode=='background':self.actions.append({'mode':'background'})
        return self.result()

    def result(self):
        approval=None
        if self.workflow:
            row=self.db.execute("SELECT * FROM record_approval_steps WHERE record_id=-1 AND status='pending'").fetchone();approval=dict(row) if row else None
        outcome='failed' if self.state=='error' or any(j['state']=='failed' for j in self.jobs) else 'rejected' if self.current and self.current['status']=='rejected' else 'passed' if self.state=='completed' else self.state
        return {'state':self.state,'outcome':outcome,'simulation':True,'scope':'workflow','creator':self.creator,'actions':deepcopy(self.actions),'match':deepcopy(self.match),
                'current':deepcopy(self.current),'workflow':deepcopy(self.workflow),'approval':approval,
                'script':deepcopy(self.active),'snapshot':self.last.get('snapshot'), 'logs':deepcopy(self.trace),
                'steps':[dict(r) for r in self.db.execute('SELECT position,name,after_step,mode,state FROM record_flow_scripts WHERE record_id=-1 ORDER BY after_step,position')] if self.workflow else [],
                'jobs':[{'position':j['script']['position'],'name':j['script']['name'],'actor':j['actor'],'state':j['state']} for j in self.jobs],
                'history':deepcopy(self.history),'effects':[{'table':o['table'],'rows':o['expected']} for o in self.shadow.access.operations]}

    def close(self):
        if self.execution:self.execution.runtime.close();self.execution=None
