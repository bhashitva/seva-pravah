'use strict';
let instance,loaded,meta={},messages=[],callIndex=0;
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
function write(value){const bytes=encoder.encode(JSON.stringify(value));if(bytes.length>262144)throw new Error('Host response limit exceeded');const ptr=instance.exports.alloc(bytes.length);new Uint8Array(instance.exports.memory.buffer,ptr,bytes.length).set(bytes);return (BigInt(bytes.length)<<32n)|BigInt(ptr);}
function host(ptr,len){
  try{
    if(len>65536)throw new Error('Host request limit exceeded');
    const request=JSON.parse(decoder.decode(new Uint8Array(instance.exports.memory.buffer,ptr,len)));
    if(request.op==='message'){if(messages.length>=16)throw new Error('Message limit exceeded');messages.push({text:String(request.args[0]??'').slice(0,2000),level:request.args[1]||'info'});return write({value:null});}
    if(request.op==='abort')throw new Error(String(request.args[0]||'Operation cancelled'));
    if(!['query','insert','update','delete'].includes(request.op))throw new Error('Unknown host capability');
    const xhr=new XMLHttpRequest();xhr.open('POST','/api/extensions/data',false);xhr.withCredentials=true;xhr.timeout=3000;
    xhr.setRequestHeader('Content-Type','application/json');xhr.setRequestHeader('X-CSRF-Token',meta.csrf);
    const body={...request,request_id:meta.runId+'-'+(++callIndex)};
    if(meta.debugSession)body.debug_session=meta.debugSession;
    if(meta.clientOperation)body.client_operation=meta.clientOperation;
    xhr.send(JSON.stringify(body));const reply=JSON.parse(xhr.responseText);
    if(xhr.status!==200)throw new Error(reply.message||'Data request failed');
    return write({value:reply.value});
  }catch(error){return write({error:error.message});}
}
async function load(){
  if(!loaded)loaded=(async()=>{const response=await fetch('/vedic-runtime.wasm');if(!response.ok)throw new Error('Runtime unavailable');const bytes=await response.arrayBuffer();const module=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(module).some(i=>i.module!=='seva'||i.name!=='call'))throw new Error('Unexpected runtime imports');instance=await WebAssembly.instantiate(module,{seva:{call:host}});})();
  return loaded;
}
function invoke(method,request){
  const bytes=encoder.encode(JSON.stringify(request));if(bytes.length>262144)throw new Error('Runtime input limit exceeded');
  const ptr=instance.exports.alloc(bytes.length);
  try{
    new Uint8Array(instance.exports.memory.buffer,ptr,bytes.length).set(bytes);
    const packed=instance.exports[method](ptr,bytes.length),resultPtr=Number(packed&0xffffffffn),resultLen=Number(packed>>32n);
    if(resultLen>1048576)throw new Error('Runtime result limit exceeded');
    try{return JSON.parse(decoder.decode(new Uint8Array(instance.exports.memory.buffer,resultPtr,resultLen)));}
    finally{instance.exports.free(resultPtr,resultLen);}
  }finally{instance.exports.free(ptr,bytes.length);}
}
self.onmessage=async event=>{
  const {id,method,request,options}=event.data;
  try{
    await load();
    if(method==='start'||method==='validate'){meta=options||{};messages=[];callIndex=0;}
    const result=invoke(method,request);self.postMessage({id,result,messages:[...messages]});
  }catch(error){self.postMessage({id,result:{state:'error',logs:[{level:'error',message:error.message}]},messages:[...messages]});}
};
