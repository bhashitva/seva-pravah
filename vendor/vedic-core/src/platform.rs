//! Platform additions; the embedding host remains the authorization boundary.
use serde_json::{json,Map,Value};
use std::cell::RefCell;
use crate::{aadhaar::Aadhaar,dosasucana::Dosa,mulya::Mulya,vastuni::{Avastha,Suchi,Vidhi}};
#[derive(Default,Clone,Copy)]
pub struct Position{pub line:usize,pub depth:usize,pub offset:usize}
pub struct Platform{pub debug:bool,pub mode:String,pub breakpoints:Vec<usize>,pub steps:u64,pub budget:u64,pub anchor:Position,pub last:Position,pub skip_once:bool,pub error_snapshot:RefCell<Option<Value>>}
impl Default for Platform{fn default()->Self{Self{debug:false,mode:"continue".into(),breakpoints:vec![],steps:0,budget:200_000,anchor:Position::default(),last:Position::default(),skip_once:false,error_snapshot:RefCell::new(None)}}}
impl Aadhaar{
    pub fn platform_position(&self)->Position{
        if self.kul_kosha==0{return Position::default();}let f=&self.kosha[self.kul_kosha-1];let offset=f.offset();
        let place=f.utsarga.sutra.vastu.sthaan.get(offset).map(String::as_str).unwrap_or("");
        let line=place.split("line ").nth(1).and_then(|p|p.split(',').next()).and_then(|s|s.parse().ok()).unwrap_or(1);
        Position{line,depth:self.kul_kosha,offset}
    }
    pub(crate) fn platform_tick(&mut self)->Result<(),Dosa>{
        if self.platform.steps>=self.platform.budget{return Err(self.throw_dosa("Platform instruction budget exceeded"));}
        let p=self.platform_position();let d=&mut self.platform;let moved=p.line!=d.anchor.line||p.depth!=d.anchor.depth;let backwards=p.depth==d.last.depth&&p.offset<=d.last.offset;
        let pause=if d.skip_once{d.skip_once=false;false}else if !d.debug{false}else{match d.mode.as_str(){"start"=>true,"step"=>moved||backwards,"over"=>p.depth<=d.anchor.depth&&(moved||backwards),"out"=>p.depth<d.anchor.depth,_=>d.breakpoints.contains(&p.line)&&(p.line!=d.last.line||p.depth!=d.last.depth||backwards)}};
        if pause{d.anchor=p;return Err(Dosa::Viram);}d.steps+=1;d.last=p;Ok(())
    }
    pub fn platform_resume(&mut self,mode:&str)->Result<(),Dosa>{self.platform.mode=mode.into();self.platform.skip_once=true;let result=self.run();if !matches!(result,Err(Dosa::Viram)){self.rashi_truncate(0);}result}
    pub fn platform_global(&mut self,name:&str,value:Mulya){let key=self.gc.intern(name.to_owned());self.vaishvik.set(key,value);self.platform_roots.push(value);}
    pub fn platform_get(&self,name:&str)->Option<Mulya>{self.vaishvik.iter().find(|(k,_)|k.s==name).map(|(_,v)|v)}
    pub fn platform_value(&mut self,value:&Value)->Mulya{
        let result=match value{Value::Null=>Mulya::Na,Value::Bool(b)=>Mulya::Tarka(*b),Value::Number(n)=>Mulya::Ank(n.as_f64().unwrap_or(0.0)),Value::String(s)=>Mulya::Vakya(self.gc.intern(s.clone())),
            Value::Array(values)=>{let values=values.iter().map(|v|self.platform_value(v)).collect();Mulya::Suchi(self.gc.alloc(Suchi::new(values)))},
            Value::Object(fields)=>{let name=self.gc.intern("मंचवस्तु".into());let class=self.gc.alloc(Vidhi::new(name));let mut object=self.gc.alloc(Avastha::new(class));for(k,v)in fields{let key=self.gc.intern(k.clone());let v=self.platform_value(v);object.fields.set(key,v);}Mulya::Avastha(object)},
        };self.platform_roots.push(result);result
    }
    pub fn platform_json(value:Mulya,depth:usize)->Value{
        if depth>5{return Value::String("…".into());}match value{Mulya::Na|Mulya::Anirdharita=>Value::Null,Mulya::Tarka(b)=>Value::Bool(b),Mulya::Ank(n)=>json!(n),Mulya::Vakya(s)=>Value::String(s.s.chars().take(8192).collect()),Mulya::Suchi(list)=>Value::Array(list.mulyas.iter().take(100).map(|v|Self::platform_json(*v,depth+1)).collect()),Mulya::Avastha(object)=>Value::Object(object.fields.iter().take(100).map(|(k,v)|(k.s.clone(),Self::platform_json(v,depth+1))).collect()),_=>Value::String(value.to_string())}
    }
    pub fn platform_snapshot(&self)->Value{
        let globals:Map<String,Value>=self.vaishvik.iter().filter(|(_,v)|!matches!(v,Mulya::MoolSutra(_))).take(100).map(|(k,v)|(k.s.clone(),Self::platform_json(v,0))).collect();
        let frames:Vec<Value>=self.kosha[..self.kul_kosha].iter().enumerate().rev().map(|(i,f)|{let end=if i+1<self.kul_kosha{self.kosha[i+1].slot}else{self.rashi_len()};json!({"function":f.utsarga.sutra.name.s,"location":f.utsarga.sutra.vastu.sthaan.get(f.offset()),"slots":self.rashi[f.slot..end].iter().take(32).enumerate().map(|(i,v)|json!({"slot":i,"value":Self::platform_json(*v,0)})).collect::<Vec<_>>()})}).collect();
        json!({"line":self.platform_position().line,"steps":self.platform.steps,"globals":globals,"frames":frames,"current":self.platform_get("current").map(|v|Self::platform_json(v,0))})
    }
}
