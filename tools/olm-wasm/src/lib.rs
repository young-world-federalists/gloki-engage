//! The few calls of vodozemac (the Matrix.org Foundation's Olm) that messages
//! use, for the browser. Nothing here is cryptography of our own: each function
//! reads a pickle, makes one vodozemac call and gives the new pickle back.
//!
//! A pickle holds secret keys as plain JSON. The app keeps it only inside the
//! blob store.ts seals. Every result with a pickle must be stored before what
//! came with it is sent or shown, or a message key could be used twice.
//!
//! An error starts with `refused:` when vodozemac turned down what the other
//! side sent, and that is final. Any other error is about this device's own
//! data and says nothing about the message.
use std::fmt::Display;

use vodozemac::olm::{Account, AccountPickle, OlmMessage, PreKeyMessage, Session, SessionConfig, SessionPickle};
use vodozemac::Curve25519PublicKey;
use wasm_bindgen::prelude::*;

type Result<T> = std::result::Result<T, JsError>;

fn refused(err: impl Display) -> JsError {
    JsError::new(&format!("refused: {err}"))
}

/// The parser's own words could quote the pickle, so they are not passed on.
fn state<T>(result: serde_json::Result<T>) -> Result<T> {
    result.map_err(|_| JsError::new("state: a stored key does not read"))
}

fn account(pickle: &str) -> Result<Account> {
    Ok(Account::from_pickle(state(serde_json::from_str::<AccountPickle>(pickle))?))
}

fn session(pickle: &str) -> Result<Session> {
    Ok(Session::from_pickle(state(serde_json::from_str::<SessionPickle>(pickle))?))
}

fn key(bytes: &[u8]) -> Result<Curve25519PublicKey> {
    Curve25519PublicKey::from_slice(bytes).map_err(refused)
}

/// A device's own keys: its identity key and the fallback key others start a session with.
#[wasm_bindgen(getter_with_clone)]
pub struct DeviceOut {
    pub pickle: String,
    pub identity: Vec<u8>,
    pub fallback: Vec<u8>,
}

fn device_out(mut account: Account) -> Result<DeviceOut> {
    account.generate_fallback_key();
    let fallback = account
        .fallback_key()
        .values()
        .next()
        .ok_or_else(|| JsError::new("no fallback key"))?
        .to_vec();
    account.mark_keys_as_published();
    Ok(DeviceOut {
        pickle: state(serde_json::to_string(&account.pickle()))?,
        identity: account.curve25519_key().to_vec(),
        fallback,
    })
}

#[wasm_bindgen]
pub fn new_device() -> Result<DeviceOut> {
    device_out(Account::new())
}

/// A new fallback key. The one before it still opens what was made with it, until the next call.
#[wasm_bindgen]
pub fn next_fallback(device: &str) -> Result<DeviceOut> {
    device_out(account(device)?)
}

#[wasm_bindgen]
pub fn start_session(device: &str, their_identity: &[u8], their_fallback: &[u8]) -> Result<String> {
    let session = account(device)?.create_outbound_session(
        SessionConfig::version_1(),
        key(their_identity)?,
        key(their_fallback)?,
    ).map_err(refused)?;
    state(serde_json::to_string(&session.pickle()))
}

#[wasm_bindgen(getter_with_clone)]
pub struct Opened {
    pub session: String,
    pub plaintext: Vec<u8>,
}

/// The other side of `start_session`, from its first message. Fails unless it came from `their_identity`.
#[wasm_bindgen]
pub fn answer_session(device: &str, their_identity: &[u8], body: &[u8]) -> Result<Opened> {
    let result = account(device)?.create_inbound_session(
        SessionConfig::version_1(),
        key(their_identity)?,
        &PreKeyMessage::from_bytes(body).map_err(refused)?,
    ).map_err(refused)?;
    Ok(Opened { session: state(serde_json::to_string(&result.session.pickle()))?, plaintext: result.plaintext })
}

#[wasm_bindgen(getter_with_clone)]
pub struct Sealed {
    pub session: String,
    /// 0: a message that can start a session at the other side. 1: an ordinary one.
    pub kind: u8,
    pub body: Vec<u8>,
}

#[wasm_bindgen]
pub fn seal(session_pickle: &str, plaintext: &[u8]) -> Result<Sealed> {
    let mut session = session(session_pickle)?;
    let (kind, body) = session.encrypt(plaintext)?.to_parts();
    Ok(Sealed { session: state(serde_json::to_string(&session.pickle()))?, kind: kind as u8, body })
}

#[wasm_bindgen]
pub fn open(session_pickle: &str, kind: u8, body: &[u8]) -> Result<Opened> {
    let mut session = session(session_pickle)?;
    let plaintext = session.decrypt(&OlmMessage::from_parts(kind as usize, body).map_err(refused)?).map_err(refused)?;
    Ok(Opened { session: state(serde_json::to_string(&session.pickle()))?, plaintext })
}

#[wasm_bindgen]
pub fn session_id(session_pickle: &str) -> Result<String> {
    Ok(session(session_pickle)?.session_id())
}

/// The session a message of kind 0 belongs to.
#[wasm_bindgen]
pub fn session_id_of(body: &[u8]) -> Result<String> {
    Ok(PreKeyMessage::from_bytes(body).map_err(refused)?.session_id())
}
