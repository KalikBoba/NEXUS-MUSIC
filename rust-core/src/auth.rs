use crate::paths::{account_file, data_dir, session_file};
use anyhow::{anyhow, Context, Result};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use rand_core::OsRng;
use argon2::Argon2;
use serde::{Deserialize, Serialize};
use std::fs;

#[derive(Serialize, Deserialize)]
struct Account {
    login: String,
    password_hash: String,
}

fn read_account() -> Option<Account> {
    let raw = fs::read_to_string(account_file()).ok()?;
    serde_json::from_str::<Account>(&raw).ok()
}

pub fn is_registered() -> bool {
    read_account().is_some()
}

fn write_session(login: &str) -> Result<()> {
    fs::create_dir_all(data_dir()).ok();
    fs::write(session_file(), login).context("запись сессии")?;
    Ok(())
}

pub fn register(login: &str, password: &str) -> Result<String> {
    let login = login.trim();
    if login.chars().count() < 2 || login.chars().count() > 32 {
        return Err(anyhow!("Логин должен быть от 2 до 32 символов"));
    }
    if password.chars().count() < 6 {
        return Err(anyhow!("Пароль должен быть не короче 6 символов"));
    }
    if is_registered() {
        return Err(anyhow!("Аккаунт уже создан"));
    }

    let salt = SaltString::generate(&mut OsRng);
    let hash = Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map_err(|e| anyhow!("ошибка хеширования пароля: {}", e))?
        .to_string();

    let account = Account {
        login: login.to_string(),
        password_hash: hash,
    };
    fs::create_dir_all(data_dir()).ok();
    fs::write(account_file(), serde_json::to_string(&account)?).context("сохранение аккаунта")?;
    write_session(login)?;
    Ok(login.to_string())
}

pub fn login(login: &str, password: &str) -> Result<Option<String>> {
    let login = login.trim();
    let Some(account) = read_account() else {
        return Ok(None);
    };
    if account.login != login {
        return Ok(None);
    }
    let parsed = PasswordHash::new(&account.password_hash)
        .map_err(|e| anyhow!("повреждённый хеш пароля: {}", e))?;
    if Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
    {
        write_session(login)?;
        Ok(Some(login.to_string()))
    } else {
        Ok(None)
    }
}

pub fn auto_login() -> Result<Option<String>> {
    let Some(account) = read_account() else {
        return Ok(None);
    };
    let Ok(session) = fs::read_to_string(session_file()) else {
        return Ok(None);
    };
    if session.trim() == account.login {
        Ok(Some(account.login))
    } else {
        Ok(None)
    }
}

pub fn logout() -> Result<()> {
    if session_file().exists() {
        fs::remove_file(session_file()).ok();
    }
    Ok(())
}

pub fn status() -> Result<(bool, Option<String>)> {
    Ok((is_registered(), auto_login()?))
}
