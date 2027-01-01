'use strict';
window.FlowDebugger=(()=>{
  let selected=null,identity=null,busy=false,epoch=0,last=null;
  let pendingStop=Promise.resolve();
  const dialog=()=>$('flow-debug-dialog');
  const api=(path,body)=>requestRaw('/api/extensions/debug'+path,'POST',body);
  const controls=()=>{
    const running=!!identity;
    dialog().querySelectorAll('[data-flow-debug]').forEach(b=>b.disabled=busy||(b.dataset.flowDebug==='start'?running:!running||b.dataset.flowDebug!=='stop'&&selected?.whole&&last?.state!=='paused'));
    for(const field of $('flow-debug-form').querySelectorAll('input,textarea'))field.disabled=busy||running&&!(selected?.whole&&field.name==='breakpoints');
    dialog().querySelectorAll('[data-flow-sim]').forEach(b=>b.disabled=busy||!running||(b.dataset.flowSim==='background'?!last?.jobs?.some(j=>j.state==='queued')||last?.state==='paused':last?.state!=='approval'));
    $('flow-case-capture').hidden=!selected?.whole;$('flow-case-capture').disabled=busy||!['completed','rejected','error','no_match'].includes(last?.state);
  };
  async function discard(id){if(id)try{await api(`/${id}/stop`,{});}catch{}}
  async function stop(){const id=identity;identity=null;pendingStop=pendingStop.then(()=>discard(id));await pendingStop;}
  function show(result){
    last=result;
    $('flow-debug-state').textContent=JSON.stringify(result,null,2);
    if(selected.whole&&result.script){if(selected.scriptPosition!==undefined&&selected.scriptPosition!==result.script.position)$('flow-debug-form').elements.breakpoints.value='';selected.scriptPosition=result.script.position;selected.source=result.script.source;}
    const line=result.state==='paused'?result.snapshot?.line:null;
    $('flow-debug-source').innerHTML=(selected.source||'').split('\n').map((text,i)=>`<li ${i+1===line?'aria-current="step"':''}><code>${esc(text)||' '}</code></li>`).join('');
    $('flow-sim-controls').hidden=!selected.whole;
    const labels={waiting:T('क्रम की प्रतीक्षा'),pending:T('निर्णय लंबित'),approved:T('स्वीकृत'),rejected:T('अस्वीकृत'),queued:T('पृष्ठभूमि कार्य'),succeeded:T('पूरा हुआ'),failed:T('असफल'),skipped:T('छोड़ा गया')};
    $('flow-sim-timeline').innerHTML=selected.whole?`<h3>${T('अनुकरण का क्रम')}</h3><p>${result.state==='no_match'?T('नमूना टिकट इस प्रवाह की शर्त से मेल नहीं खाता।'):esc(result.match?.path_name||T('मुख्य पथ'))}</p><ol>${(result.workflow?.approval_steps||[]).map(s=>`<li>${esc(s.name)} · ${esc(s.team)} · ${labels[s.status]||esc(s.status)}</li>`).join('')}${(result.steps||[]).map(s=>`<li>${esc(s.name)} · ${labels[s.state]||esc(s.state)}</li>`).join('')}</ol>`:'';
  }
  async function action(mode){
    if(busy)return;busy=true;controls();const ticket=epoch;$('flow-debug-error').textContent='';
    try{
      await pendingStop;
      if(mode==='stop'){await stop();show({state:'stopped',simulation:true});return;}
      const form=$('flow-debug-form'),breakpoints=form.elements.breakpoints.value.split(',').filter(s=>s.trim()).map(Number);
      if(breakpoints.some(n=>!Number.isSafeInteger(n)||n<1||n>(selected.whole?10000:selected.source.split('\n').length))||breakpoints.length>32)throw new Error(T('कृपया मान्य मान दें।'));
      const context=selected.whole?{workflow:selected.model}:{workflow_step:selected.step};
      if(mode==='start'&&selected.whole)selected.scriptPosition=undefined;
      const reply=mode==='start'?await api('',{source:selected.source,target:'server',table:'records',as_user:form.elements.as_user.value.trim(),current:JSON.parse(form.elements.current.value),breakpoints,...context}):await api(`/${identity}/resume`,{mode,breakpoints,approval_position:last?.approval?.position,decision_actor:$('flow-decision-actor').value.trim(),reason:$('flow-decision-reason').value});
      if(ticket!==epoch||!dialog().open){await discard(reply.id);return;}
      identity=reply.id;show(reply.result);
      if(selected.whole?['completed','rejected','error','no_match'].includes(reply.result.state):reply.result.state!=='paused')await stop();
    }catch(error){if(ticket===epoch){$('flow-debug-error').textContent=error.message;if(!selected.whole)await stop();}}
    finally{busy=false;controls();}
  }
  function open(path,index,pathIndex){
    if(!data.admin||!data.extensions_enabled)return;
    const s=path.scripts[index],model=flowModel(),team=pathIndex?path.team:model.team;
    selected={source:s.source,step:{name:s.name,position:index,path_position:pathIndex,path_name:pathIndex?path.name:T('मुख्य पथ'),after_step:Number(s.after_step),mode:s.mode,work_team:team,steps:structuredClone(path.steps)}};
    $('flow-debug-title').textContent=T('वैदिक चरण का परीक्षण');
    const form=$('flow-debug-form');form.elements.current.value=JSON.stringify({kind:model.kind,priority:path.field==='priority'?path.value:model.priority||'3',title:T('वैदिक चरण का परीक्षण'),description:'',department:path.field==='department'?path.value:'IT'},null,2);
    form.elements.as_user.value='';form.elements.breakpoints.value='';$('flow-debug-error').textContent='';$('flow-debug-state').textContent='';show({state:'ready',simulation:true});controls();showAccessibleDialog('flow-debug-dialog');
  }
  function openWorkflow(){
    if(!data.admin||!data.extensions_enabled)return;
    selected={whole:true,model:structuredClone(flowModel()),source:''};
    const form=$('flow-debug-form');form.elements.current.value=JSON.stringify({kind:selected.model.kind,priority:selected.model.priority||'3',title:T('पूरे प्रवाह का परीक्षण'),description:'',department:'IT'},null,2);
    form.elements.as_user.value='';form.elements.breakpoints.value='';$('flow-decision-actor').value='';$('flow-decision-reason').value='';$('flow-debug-error').textContent='';$('flow-debug-title').textContent=T('पूरे प्रवाह का परीक्षण');show({state:'ready',simulation:true});controls();showAccessibleDialog('flow-debug-dialog');
  }
  document.addEventListener('DOMContentLoaded',()=>{
    $('flow-debug-form').onsubmit=e=>{e.preventDefault();void action('start');};
    dialog().querySelectorAll('[data-flow-debug]').forEach(b=>{if(b.dataset.flowDebug!=='start')b.onclick=()=>void action(b.dataset.flowDebug);});
    dialog().querySelectorAll('[data-flow-sim]').forEach(b=>b.onclick=()=>void action(b.dataset.flowSim));
    $('flow-simulate').onclick=openWorkflow;
    $('flow-case-capture').onclick=()=>{
      const form=$('flow-debug-form'),expected={outcome:last.outcome,state:last.state,approvals:(last.workflow?.approval_steps||[]).map(s=>s.status),scripts:(last.steps||[]).map(s=>s.state),jobs:(last.jobs||[]).map(s=>s.state)};
      if(last.match?.path_position!==undefined)expected.path_position=last.match.path_position;
      if(last.current)expected.current=Object.fromEntries(Object.entries(last.current).filter(([k])=>['status','team'].includes(k)||k.startsWith('u_')));
      void FlowCases.open($('flow-form').dataset.id,{name:'',creator:last.creator,sample:JSON.parse(form.elements.current.value),actions:last.actions||[],expected});
    };
    dialog().querySelector('[data-close-flow-debug]').onclick=()=>dialog().close();
    dialog().addEventListener('close',()=>{++epoch;void stop();});
    $('flow-dialog').addEventListener('close',()=>{if(dialog().open)dialog().close();});
  });
  return {open,openWorkflow};
})();
