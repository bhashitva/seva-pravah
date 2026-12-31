use std::fs;
use std::io;
use std::path::Path;
use std::path::PathBuf;

#[derive(Debug, Clone)]
pub struct Sourcecode<'sc> {
    pub path: &'sc str,
    pub code: String,
}

impl<'sc> Sourcecode<'sc> {
    pub fn new(filepath: &'sc str) -> io::Result<Sourcecode<'sc>> {
        // let abs_path = fs::canonicalize(filepath)?;
        let path = Path::new(filepath);
        let code = fs::read_to_string(path)?;
        Ok(Sourcecode {
            path: path.to_str().unwrap(),
            code,
        })
    }
}

pub fn import_path(source: &str, specifier: &str) -> Result<PathBuf, String> {
    let _ = (source, specifier);
    Err("Imports are disabled in platform scripts".into())
}
