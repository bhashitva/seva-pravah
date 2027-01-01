"""Build a bounded, synthetic workflow transition in the debugger's private copy."""
from copy import deepcopy
from .data import columns, convert, encoded, fail, stamp
from .workflows import definition


def prepare(shadow, who, body):
    spec=body['workflow_step'];sample=body.get('current',{})
    if not isinstance(spec,dict) or not isinstance(sample,dict):fail('Workflow sample must be an object')
    if len(encoded(sample).encode())>32768:fail('Workflow sample limit is 32 KiB')
    if body.get('record_id') or body.get('target','server')!='server':fail('Workflow debugging requires a server-side sample')
    source=body.get('source')
    if not isinstance(source,str) or not 1<=len(source.encode())<=8192:fail('Workflow source limit is 8 KiB per step')
    def text(key,default='',limit=80):
        value=spec.get(key,default)
        if not isinstance(value,str) or len(value)>limit:fail('Invalid workflow debug '+key)
        return value
    def position(key,maximum):
        value=spec.get(key,0)
        if type(value) is not int or not 0<=value<=maximum:fail('Invalid workflow debug '+key)
        return value
    steps=spec.get('steps',[])
    if not isinstance(steps,list) or len(steps)>5:fail('Workflow approval limit exceeded')
    boundary=position('after_step',len(steps));team=text('work_team',limit=120)
    current={'id':-1,'kind':'incident','title':'Workflow debug sample','description':'','priority':'3',
             'status':'new','assignee':'','department':'IT','ci':None,'creator':who,'created':stamp(),'updated':stamp()}
    cols=columns(shadow.db,'records')
    for key,value in sample.items():
        if key not in cols or key in ['id','creator','_ext_revision','created','updated']:fail('Unknown or protected sample field: '+key)
        value=convert(value,cols[key]);current[key]=bool(value) if cols[key]['type']=='boolean' and value is not None else value
    current['team']=team
    workflow={'flow_id':'-1','version':'0','path_position':str(position('path_position',8)),
              'path_name':text('path_name'),'work_team':team,'approved_position':str(boundary),'approval_steps':[]}
    for index,item in enumerate(steps,1):
        if not isinstance(item,dict) or not isinstance(item.get('name'),str) or not 1<=len(item['name'])<=80:fail('Invalid sample approval')
        review_team=item.get('team') or team
        if not isinstance(review_team,str) or len(review_team)>120:fail('Invalid sample approval team')
        status='approved' if index<=boundary else 'pending' if index==boundary+1 else 'waiting'
        workflow['approval_steps'].append({'position':str(index),'name':item['name'],'team':review_team,
                                  'status':status,'reviewer':who if index<=boundary else '', 'reason':'','decided':stamp() if index<=boundary else ''})
    current['status']='awaiting_approval' if boundary<len(steps) else 'in_progress' if boundary else current['status']
    current['team']=workflow['approval_steps'][boundary]['team'] if boundary<len(steps) else team
    shadow.overlay('records',current)
    row=dict(shadow.db.execute('SELECT * FROM records WHERE id=-1').fetchone())
    current={k:bool(v) if cols[k]['type']=='boolean' and v is not None else v for k,v in row.items()}
    current['team']=workflow['approval_steps'][boundary]['team'] if boundary<len(steps) else team
    for table in ['record_approval_steps','approvals','record_flow_paths','record_flows']:shadow.ensure(table)
    for step in workflow['approval_steps']:
        step={'record_id':-1,**step}
        names=list(step)
        shadow.db.execute('INSERT INTO record_approval_steps ('+','.join(names)+') VALUES ('+','.join('?' for _ in names)+')',list(step.values()))
    workflow['approval']={'status':'approved' if boundary==len(steps) else 'pending','reviewer':who if boundary else '','reason':''} if steps else {}
    if steps:shadow.db.execute('INSERT INTO approvals(record_id,status,reviewer,reason) VALUES (?,?,?,?)',(-1,*workflow['approval'].values()))
    # Match production's flow-path query context without publishing or creating a real record.
    shadow.db.execute('INSERT INTO record_flow_paths(record_id,flow_id,version,path_position,name,work_team) VALUES (?,?,?,?,?,?)',
                      (-1,-1,0,workflow['path_position'],workflow['path_name'],team))
    shadow.db.execute('INSERT INTO record_flows VALUES (?,?,?)',(-1,-1,0))
    if boundary==0:shadow.access.allow_current=-1
    rule=definition({'position':position('position',7),'name':text('name','Debug'),'after_step':boundary,
                     'mode':text('mode','sync'),'source':source},workflow,'create' if boundary==0 else 'approve')
    if rule['mode'] not in ['sync','async']:fail('Invalid workflow execution mode')
    breakpoints(body,len(source.splitlines()))
    return rule,current


def breakpoints(body,lines):
    points=body.get('breakpoints',[])
    if not isinstance(points,list) or len(points)>32 or any(type(p) is not int or not 1<=p<=lines for p in points):fail('Invalid workflow breakpoints')


def snapshot(session,result):
    """Apply the same read-only-current contract as published workflow steps."""
    result=deepcopy(result)
    if result.get('snapshot',{}).get('current',session['original'])!=session['original']:
        result['state']='error'
        result.setdefault('logs',[]).append({'level':'error','message':'Workflow current is read-only; use CRUD capabilities'})
    result['effects']=[{'table':op['table'],'rows':op['expected']} for op in session['shadow'].access.operations]
    result['messages']=deepcopy(session['engine'].messages)
    result['simulation']=True
    return result
