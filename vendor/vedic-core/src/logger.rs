use std::cell::RefCell;
thread_local! { static LOGS: RefCell<Vec<(bool,String)>> = const { RefCell::new(Vec::new()) }; }
fn capture(error:bool,message:&str){LOGS.with(|logs|{let mut logs=logs.borrow_mut();if logs.len()<128&&logs.iter().map(|(_,m)|m.len()).sum::<usize>()<16384{logs.push((error,message.chars().take(2048).collect()));}});}
pub fn log(message:&str){capture(false,message);}
pub fn log_dosa(message:&str){capture(true,message);}
pub fn take()->Vec<(bool,String)>{LOGS.with(|logs|std::mem::take(&mut *logs.borrow_mut()))}
pub(crate) fn log_insertion(heading:&str,line:&str,prefix:&str,delimiter:char){log_dosa(&format!("{heading}\n{line}\n{}^ insert '{delimiter}' here", " ".repeat(prefix.chars().count().min(2048))));}
