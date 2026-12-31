use serde_json::{json,Value};
use std::cell::RefCell;
use vedic_core::{aadhaar::Aadhaar,dosasucana::Dosa,fetchsource::Sourcecode,logger,moolsutra::MoolSutra,mulya::Mulya,parser::Parser};
thread_local! {static VM:RefCell<Option<Box<Aadhaar>>>=const{RefCell::new(None)};}
#[link(wasm_import_module="seva")]extern "C" {fn call(ptr:u32,len:u32)->u64;}
#[no_mangle]pub extern "C" fn alloc(len:u32)->u32{assert!(len<=2_097_152);Box::into_raw(vec![0u8;len as usize].into_boxed_slice()) as *mut u8 as u32}
#[no_mangle]pub unsafe extern "C" fn free(ptr:u32,len:u32){drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr as *mut u8,len as usize)));}
fn response(value:Value)->u64{let bytes=serde_json::to_vec(&value).unwrap().into_boxed_slice();let len=bytes.len()as u64;let ptr=Box::into_raw(bytes)as *mut u8 as u32;(len<<32)|ptr as u64}
unsafe fn input(ptr:u32,len:u32)->Value{serde_json::from_slice(std::slice::from_raw_parts(ptr as *const u8,len as usize)).unwrap_or(Value::Null)}
fn host(vm:&mut Aadhaar,from:usize,op:&str)->Result<Mulya,Dosa>{
    let args:Vec<Value>=vm.rashi[from..vm.rashi_len()].iter().map(|v|Aadhaar::platform_json(*v,0)).collect();let bytes=serde_json::to_vec(&json!({"op":op,"args":args})).unwrap();
    let result=unsafe{call(bytes.as_ptr()as u32,bytes.len()as u32)};let ptr=result as u32;let len=(result>>32)as u32;if len>262144{return Err(vm.throw_dosa("Host response limit exceeded"));}
    let value=unsafe{input(ptr,len)};unsafe{free(ptr,len)};if let Some(error)=value.get("error").and_then(Value::as_str){return Err(vm.throw_dosa(error));}Ok(vm.platform_value(&value["value"]))
}
macro_rules! host_fn{($name:ident,$op:literal)=>{fn $name(vm:&mut Aadhaar,from:usize)->Result<Mulya,Dosa>{host(vm,from,$op)}};}
host_fn!(query,"query");host_fn!(insert,"insert");host_fn!(update,"update");host_fn!(delete,"delete");host_fn!(message,"message");host_fn!(abort,"abort");
fn setup(request:&Value)->Box<Aadhaar>{
    let mut vm=Box::new(Aadhaar::new());vm.prarambha();for(name,function)in [("खोजो",query as fn(&mut Aadhaar,usize)->Result<Mulya,Dosa>),("जोड़ो",insert),("बदलो",update),("मिटाओ",delete),("सूचना",message),("रद्द",abort)]{vm.define_mool(name,MoolSutra(function));}
    for(name,alias,key)in [("current","वर्तमान","current"),("previous","पूर्व","previous"),("context","संदर्भ","context")]{let value=vm.platform_value(&request[key]);vm.platform_global(name,value);vm.platform_global(alias,value);}
    vm.platform.debug=request["debug"].as_bool().unwrap_or(false);vm.platform.mode=if vm.platform.debug{"start"}else{"continue"}.into();vm.platform.breakpoints=request["breakpoints"].as_array().map(|v|v.iter().filter_map(Value::as_u64).map(|v|v as usize).collect()).unwrap_or_default();vm
}
fn finish(vm:&Aadhaar,result:&Result<(),Dosa>)->Value{let state=match result{Ok(_)=>"completed",Err(Dosa::Viram)=>"paused",Err(_)=>"error"};let snapshot=if state=="error"{vm.platform.error_snapshot.borrow().clone().unwrap_or_else(||vm.platform_snapshot())}else{vm.platform_snapshot()};json!({"state":state,"snapshot":snapshot,"logs":logger::take().into_iter().map(|(error,message)|json!({"level":if error{"error"}else{"info"},"message":message})).collect::<Vec<_>>()})}
#[no_mangle]pub unsafe extern "C" fn start(ptr:u32,len:u32)->u64{
    let request=input(ptr,len);let _=logger::take();let mut vm=setup(&request);let source=request["source"].as_str().unwrap_or("");if source.len()>65536{return response(json!({"state":"error","logs":[{"level":"error","message":"Source limit exceeded"}]}));}
    let result=vm.vyakhyati(Sourcecode{code:source.to_owned(),path:"extension.ved"});let reply=finish(&vm,&result);VM.with(|slot|*slot.borrow_mut()=if matches!(result,Err(Dosa::Viram)){Some(vm)}else{None});response(reply)
}
#[no_mangle]pub unsafe extern "C" fn resume(ptr:u32,len:u32)->u64{
    let request=input(ptr,len);VM.with(|slot|{let mut slot=slot.borrow_mut();let Some(vm)=slot.as_mut()else{return response(json!({"state":"error","logs":[]}));};let mode=request["mode"].as_str().unwrap_or("continue");if !["continue","step","over","out"].contains(&mode){return response(json!({"state":"error","logs":[]}));}if let Some(b)=request["breakpoints"].as_array(){vm.platform.breakpoints=b.iter().filter_map(Value::as_u64).map(|v|v as usize).collect();}let result=vm.platform_resume(mode);let reply=finish(vm,&result);if !matches!(result,Err(Dosa::Viram)){*slot=None;}response(reply)})
}
#[no_mangle]pub unsafe extern "C" fn validate(ptr:u32,len:u32)->u64{
    let request=input(ptr,len);let _=logger::take();let mut vm=setup(&request);let source=request["source"].as_str().unwrap_or("");let valid=source.len()<=65536&&Parser::parse(Sourcecode{code:source.into(),path:"extension.ved"},&mut vm.gc).is_ok();response(json!({"valid":valid,"logs":logger::take().into_iter().map(|(_,message)|json!({"level":"error","message":message})).collect::<Vec<_>>() }))
}
