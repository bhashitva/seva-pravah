'use strict';
// User code is interpreted only inside the Vedic WebAssembly worker.
window.ClientExtensions=(()=>{
  let transport,debugWorker;
  function configure(fn){transport=fn;}
  function worker(){
    const instance=new Worker('/vedic-worker.js'),pending=new Map();let serial=0;
    instance.onmessage=e=>{const task=pending.get(e.data.id);if(task){clearTimeout(task.timer);pending.delete(e.data.id);task.resolve(e.data);}};
    instance.onerror=()=>{for(const task of pending.values()){clearTimeout(task.timer);task.reject(new Error('Vedic worker failed'));}pending.clear();};
    return {invoke(method,request,options={},timeout=12000){return new Promise((resolve,reject)=>{const id=++serial;const timer=setTimeout(()=>{pending.delete(id);instance.terminate();reject(new Error('Vedic worker deadline exceeded'));},timeout);pending.set(id,{resolve,reject,timer});instance.postMessage({id,method,request,options});});},close(){instance.terminate();for(const task of pending.values()){clearTimeout(task.timer);task.reject(new Error('Vedic worker stopped'));}pending.clear();}};
  }
  async function execute(rule,current,previous,context,options={}){
    const vm=worker();
    try{
      const reply=await vm.invoke('start',{source:rule.source,current,previous,context},options);
      if(reply.result.state!=='completed')throw new Error(reply.result.logs?.find(l=>l.level==='error')?.message||'Vedic script failed');
      return {current:reply.result.snapshot.current,messages:reply.messages,logs:reply.result.logs};
    }finally{vm.close();}
  }
  function operation(path,method){
    if(!['POST','PUT'].includes(method))return null;
    if(path==='/api/records')return {table:'records',operation:'create'};
    if(path==='/api/assets')return {table:'assets',operation:'create'};
    if(path==='/api/relations')return {table:'relations',operation:'create'};
    let match=path.match(/^\/api\/records\/(\d+)(?:\/(assignee|team))?$/);
    if(match)return {table:'records',operation:match[2]==='assignee'?'assign':match[2]==='team'?'team':'update',id:match[1]};
    match=path.match(/^\/api\/(comments|approvals)\/(\d+)$/);
    return match?{table:'records',operation:match[1]==='comments'?'comment':'approve',id:match[2]}:null;
  }
  function notify(items){for(const item of items||[])if(typeof toast==='function')toast(item.text);}
  async function rules(event,timing){return (await transport('/api/extensions/client','POST',{...event,timing})).rules;}
  async function before(path,method,input){
    const event=operation(path,method);if(!event||!session?.authenticated||!transport||!data.extensions_enabled)return {body:input};
    const previous=event.id?{...(data.records.find(r=>r.id===event.id)||{})}:null;
    const matched=await rules(event,'before');if(!matched.length)return {body:input,event,previous};
    const staged=await transport('/api/extensions/client/start','POST',event);let current={...(previous||{}),...input,...(input.custom||{})};delete current.custom;
    try{
      for(const rule of matched){const result=await execute(rule,current,previous,{...event,timing:'before',user:{username:session.user}}, {csrf:session.csrf,runId:crypto.randomUUID(),clientOperation:staged.id});current=result.current;notify(result.messages);}
      const body={...input};for(const key of Object.keys(body))if(Object.hasOwn(current,key))body[key]=current[key];
      for(const [key,value] of Object.entries(current))if(/^u_[a-z][a-z0-9_]*$/.test(key)){body.custom||={};body.custom[key]=value;}
      body._client_extension_run=staged.id;return {body,event,previous,clientOperation:staged.id};
    }catch(error){await cancel(staged.id);throw error;}
  }
  async function cancel(id){if(id)try{await transport('/api/extensions/client/'+id+'/stop','POST',{});}catch{}}
  async function after(event,current,previous){
    if(!event||!session?.authenticated||!transport||!data.extensions_enabled)return;
    const matched=await rules(event,'after');
    if(!matched.length)return;
    const identity=event.id||current?.id;
    if(identity&&['records','assets'].includes(event.table)){
      const result=await transport('/api/extensions/data','POST',{op:'query',args:[event.table,[['id','=',event.table==='records'?Number(identity):identity]],1]});
      if(!result.value.length)return;current=result.value[0];
    }
    const run=async rule=>{const result=await execute(rule,current,previous,{...event,timing:'after',user:{username:session.user}}, {csrf:session.csrf,runId:crypto.randomUUID()});notify(result.messages);};
    for(const rule of matched)if(rule.mode==='async')void run(rule).catch(error=>toast(error.message));else await run(rule);
  }
  async function formEvent(form,event,changed){
    if(!transport||!session?.authenticated||!data.extensions_enabled)return;
    const table=form.dataset.kind==='asset'?'assets':'records';
    if(form.dataset.kind==='relation')return;
    const original=Object.fromEntries(new FormData(form));const generation=(Number(form.dataset.extensionGeneration)||0)+1;form.dataset.extensionGeneration=String(generation);
    try{
      let current={...original};const matched=await rules({table,operation:event},'after');
      for(const rule of matched){const result=await execute(rule,current,null,{table,operation:event,changed_field:changed||'',user:{username:session.user}}, {csrf:session.csrf,runId:crypto.randomUUID()});current=result.current;notify(result.messages);}
      if(!form.isConnected||form.dataset.extensionGeneration!==String(generation))return;
      for(const [name,value] of Object.entries(current||{})){const field=form.elements.namedItem(name);if(field&&typeof field.value==='string'&&field.value===original[name]&&['string','number','boolean'].includes(typeof value))field.value=String(value);}
    }catch(error){if(typeof toast==='function')toast(error.message);}
  }
  function debug(){if(debugWorker)debugWorker.close();debugWorker=worker();return debugWorker;}
  function stopDebug(){debugWorker?.close();debugWorker=null;}
  return {configure,before,after,cancel,formEvent,debug,stopDebug};
})();
