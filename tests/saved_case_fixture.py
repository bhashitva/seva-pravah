"""Explicit baseline cases for pre-existing publication regression fixtures."""
def prepare_case(client,identity):
    code,catalog=client.call('/api/flows');assert code==200
    flow=next(f for f in catalog['flows'] if f['id']==identity)
    paths=[p for p in catalog['paths'] if p['flow_id']==identity and p['version']=='0']
    def path(p):
        return dict(name=p['name'],field=p['field'],value=p['value'],team=p['team'],
                    steps=[dict(name=s['name'],team=s['team']) for s in catalog['steps'] if s['flow_id']==identity and s['version']=='0' and s['path_position']==p['position']],
                    scripts=[{k:s[k] for k in ['name','source','mode','after_step']} for s in catalog['scripts'] if s['flow_id']==identity and s['version']=='0' and s['path_position']==p['position']])
    main=path(next(p for p in paths if p['position']=='0'));model={k:flow[k] for k in ['name','kind','priority','team','approval']}
    model.update(steps=main['steps'],scripts=main['scripts'],branches=[path(p) for p in paths if p['position']!='0'])
    sample={'kind':flow['kind'],'priority':flow['priority'] or '3'}
    code,run=client.call('/api/extensions/debug','POST',{'workflow':model,'current':sample});assert code==200,(code,run)
    identity_run=run['id'];result=run['result']
    try:
        for _ in range(40):
            state=result['state']
            if state in ['completed','rejected','error','no_match']:break
            body={'mode':'continue'} if state=='paused' else {'mode':'approve','approval_position':result['approval']['position']} if state=='approval' else {'mode':'background'}
            code,value=client.call('/api/extensions/debug/'+identity_run+'/resume','POST',body);assert code==200,(code,value);result=value['result']
        else:raise AssertionError('Fixture replay did not finish')
    finally:assert client.call('/api/extensions/debug/'+identity_run+'/stop','POST',{})[0]==200
    case=dict(name='Publication regression baseline',sample=sample,creator=result['creator'],actions=result['actions'],expected={'outcome':result['outcome'],'state':result['state']})
    base='/api/extensions/flow-tests/'+identity
    code,saved=client.call(base);assert code==200
    old=next((c for c in saved['cases'] if c['name']==case['name']),None)
    if old:case['revision']=old['revision']
    code,value=client.call(base+('/'+old['id'] if old else ''),'PUT' if old else 'POST',case);assert code==200,(code,value)
