//! API Key 存放在 Windows 凭据管理器（按当前 Windows 用户加密）。
//! 目标名格式：`FateloomAI/<scope>/<name>`，scope 为 dev 或 share，两套互不干扰。

#[cfg(windows)]
mod imp {
    use std::ptr;
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_NOT_FOUND};
    use windows_sys::Win32::Security::Credentials::{
        CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE,
        CRED_TYPE_GENERIC,
    };

    const MAX_BLOB: usize = 2048;

    fn valid_scope(value: &str) -> Result<(), String> {
        if value == "dev" || value == "share" {
            Ok(())
        } else {
            Err("非法的密钥命名空间。".into())
        }
    }

    fn valid_part(value: &str) -> Result<(), String> {
        let ok = !value.is_empty()
            && value.len() <= 32
            && value.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
        if ok { Ok(()) } else { Err("非法的密钥名称。".into()) }
    }

    fn target(scope: &str, name: &str) -> Result<Vec<u16>, String> {
        valid_scope(scope)?;
        valid_part(name)?;
        Ok(format!("FateloomAI/{scope}/{name}").encode_utf16().chain(std::iter::once(0)).collect())
    }

    pub fn get(scope: &str, name: &str) -> Result<Option<String>, String> {
        let t = target(scope, name)?;
        let mut cred: *mut CREDENTIALW = ptr::null_mut();
        // SAFETY: t is NUL-terminated UTF-16; cred is a valid out-pointer.
        let ok = unsafe { CredReadW(t.as_ptr(), CRED_TYPE_GENERIC, 0, &mut cred) };
        if ok == 0 {
            // SAFETY: GetLastError reads thread-local state.
            let code = unsafe { GetLastError() };
            if code == ERROR_NOT_FOUND {
                return Ok(None);
            }
            return Err(format!("读取系统凭据失败（错误码 {code}）。"));
        }
        // SAFETY: CredReadW succeeded, so cred is valid until CredFree.
        let value = unsafe {
            let c = &*cred;
            let bytes = if c.CredentialBlob.is_null() {
                &[][..]
            } else {
                std::slice::from_raw_parts(c.CredentialBlob, c.CredentialBlobSize as usize)
            };
            let text = String::from_utf8(bytes.to_vec()).map_err(|_| "保存的密钥格式异常。".to_string());
            CredFree(cred.cast());
            text?
        };
        Ok(Some(value))
    }

    pub fn put(scope: &str, name: &str, value: &str) -> Result<(), String> {
        if value.is_empty() || value.len() > MAX_BLOB {
            return Err("密钥长度不合法。".into());
        }
        let t = target(scope, name)?;
        let mut blob = value.as_bytes().to_vec();
        // SAFETY: zeroed CREDENTIALW is a valid starting point; all pointers below outlive the call.
        let mut cred: CREDENTIALW = unsafe { std::mem::zeroed() };
        cred.Type = CRED_TYPE_GENERIC;
        cred.TargetName = t.as_ptr() as *mut u16;
        cred.CredentialBlobSize = blob.len() as u32;
        cred.CredentialBlob = blob.as_mut_ptr();
        cred.Persist = CRED_PERSIST_LOCAL_MACHINE;
        // SAFETY: cred points to live buffers for the duration of the call.
        let ok = unsafe { CredWriteW(&cred, 0) };
        blob.iter_mut().for_each(|b| *b = 0);
        if ok == 0 {
            // SAFETY: GetLastError reads thread-local state.
            let code = unsafe { GetLastError() };
            return Err(format!("写入系统凭据失败（错误码 {code}）。"));
        }
        Ok(())
    }

    pub fn delete(scope: &str, name: &str) -> Result<(), String> {
        let t = target(scope, name)?;
        // SAFETY: t is NUL-terminated UTF-16.
        let ok = unsafe { CredDeleteW(t.as_ptr(), CRED_TYPE_GENERIC, 0) };
        if ok == 0 {
            // SAFETY: GetLastError reads thread-local state.
            let code = unsafe { GetLastError() };
            if code != ERROR_NOT_FOUND {
                return Err(format!("删除系统凭据失败（错误码 {code}）。"));
            }
        }
        Ok(())
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn get(_: &str, _: &str) -> Result<Option<String>, String> {
        Err("当前系统不支持凭据管理器。".into())
    }
    pub fn put(_: &str, _: &str, _: &str) -> Result<(), String> {
        Err("当前系统不支持凭据管理器。".into())
    }
    pub fn delete(_: &str, _: &str) -> Result<(), String> {
        Err("当前系统不支持凭据管理器。".into())
    }
}

#[tauri::command]
pub fn secret_get(scope: String, name: String) -> Result<Option<String>, String> {
    imp::get(&scope, &name)
}

#[tauri::command]
pub fn secret_put(scope: String, name: String, value: String) -> Result<(), String> {
    imp::put(&scope, &name, &value)
}

#[tauri::command]
pub fn secret_delete(scope: String, name: String) -> Result<(), String> {
    imp::delete(&scope, &name)
}
