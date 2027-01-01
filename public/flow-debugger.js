'use strict';
window.FlowDebugger=(()=>{
  let selected=null,identity=null,busy=false,epoch=0;
  let pendingStop=Promise.resolve();
  const dialog=()=>$('flow-debug-dialog');
  const api=(path,body)=>requestRaw('/api/extensions/debug'+path,'POST',body);
  const controls=()=>{
    const running=!!identity;
    dialog().querySelectorAll('[data-flow-debug]').forEach(b=>b.disabled=busy||(b.dataset.flowDebug==='start'?running:!running));
    for(const field of $('flow-debug-form').querySelectorAll('input,textarea'))field.disabled=busy||running;
  };
  async function discard(id){if(id)try{await api(`/${id}/stop`,{});}catch{}}
  async function stop(){const id=identity;identity=null;pendingStop=pendingStop.then(()=>discard(id));await pendingStop;}
  function show(result){
    $('flow-debug-state').textContent=JSON.stringify(result,null,2);
    const line=result.snapshot?.line;
    $('flow-debug-source').innerHTML=selected.source.split('\n').map((text,i)=>`<li ${i+1===line?'aria-current="step"':''}><code>${esc(text)||' '}</code></li>`).join('');
  }
  async function action(mode){
    if(busy)return;busy=true;controls();const ticket=epoch;$('flow-debug-error').textContent='';
    try{
      await pendingStop;
      if(mode==='stop'){await stop();show({state:'stopped',simulation:true});return;}
      const form=$('flow-debug-form'),breakpoints=form.elements.breakpoints.value.split(',').filter(s=>s.trim()).map(Number);
      if(breakpoints.some(n=>!Number.isSafeInteger(n)||n<1||n>selected.source.split('\n').length)||breakpoints.length>32)throw new Error(T('कृपया मान्य मान दें।'));
      const reply=mode==='start'?await api('',{source:selected.source,target:'server',table:'records',as_user:form.elements.as_user.value.trim(),current:JSON.parse(form.elements.current.value),breakpoints,workflow_step:selected.step}):await api(`/${identity}/resume`,{mode,breakpoints});
      if(ticket!==epoch||!dialog().open){await discard(reply.id);return;}
      identity=reply.id;show(reply.result);
      if(reply.result.state!=='paused')await stop();
    }catch(error){if(ticket===epoch){$('flow-debug-error').textContent=error.message;await stop();}}
    finally{busy=false;controls();}
  }
  function open(path,index,pathIndex){
    if(!data.admin||!data.extensions_enabled)return;
    const s=path.scripts[index],model=flowModel(),team=pathIndex?path.team:model.team;
    selected={source:s.source,step:{name:s.name,position:index,path_position:pathIndex,path_name:pathIndex?path.name:T('मुख्य पथ'),after_step:Number(s.after_step),mode:s.mode,work_team:team,steps:structuredClone(path.steps)}};
    const form=$('flow-debug-form');form.elements.current.value=JSON.stringify({kind:model.kind,priority:path.field==='priority'?path.value:model.priority||'3',title:T('वैदिक चरण का परीक्षण'),description:'',department:path.field==='department'?path.value:'IT'},null,2);
    form.elements.as_user.value='';form.elements.breakpoints.value='';$('flow-debug-error').textContent='';$('flow-debug-state').textContent='';show({state:'ready',simulation:true});controls();showAccessibleDialog('flow-debug-dialog');
  }
  document.addEventListener('DOMContentLoaded',()=>{
    $('flow-debug-form').onsubmit=e=>{e.preventDefault();void action('start');};
    dialog().querySelectorAll('[data-flow-debug]').forEach(b=>{if(b.dataset.flowDebug!=='start')b.onclick=()=>void action(b.dataset.flowDebug);});
    dialog().querySelector('[data-close-flow-debug]').onclick=()=>dialog().close();
    dialog().addEventListener('close',()=>{++epoch;void stop();});
    $('flow-dialog').addEventListener('close',()=>{if(dialog().open)dialog().close();});
  });
  return {open};
})();
