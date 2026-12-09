use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::env;
use std::io::{self, BufRead, Read, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HostCommand {
    op: String,
    #[serde(default)]
    task_id: String,
    #[serde(default)]
    cwd: String,
    #[serde(default)]
    data: String,
    #[serde(default)]
    cols: Option<u16>,
    #[serde(default)]
    rows: Option<u16>,
}

struct ManagedPtySession {
    pid: u32,
    cwd: String,
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

fn emit(out: &Arc<Mutex<io::BufWriter<io::Stdout>>>, value: Value) {
    if let Ok(mut guard) = out.lock() {
        if let Ok(line) = serde_json::to_string(&value) {
            let _ = writeln!(guard, "{line}");
            let _ = guard.flush();
        }
    }
}

fn clamp_size(cols: Option<u16>, rows: Option<u16>) -> PtySize {
    PtySize {
        cols: cols.unwrap_or(100).clamp(20, 400),
        rows: rows.unwrap_or(28).clamp(5, 160),
        pixel_width: 0,
        pixel_height: 0,
    }
}

fn spawn_pty_session(
    task_id: &str,
    cwd: &str,
    cols: Option<u16>,
    rows: Option<u16>,
    out: Arc<Mutex<io::BufWriter<io::Stdout>>>,
    sessions: Arc<Mutex<HashMap<String, ManagedPtySession>>>,
) -> Result<(u32, String), String> {
    let safe_cwd = if Path::new(cwd).exists() {
        cwd.to_string()
    } else {
        env::current_dir()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|_| ".".to_string())
    };

    let pty_system = native_pty_system();
    let size = clamp_size(cols, rows);
    let pair = pty_system
        .openpty(size)
        .map_err(|e| format!("Failed to open PTY: {e}"))?;

    #[cfg(windows)]
    let mut cmd = {
        let mut c = CommandBuilder::new("powershell.exe");
        c.arg("-NoLogo");
        c
    };

    #[cfg(not(windows))]
    let mut cmd = {
        let shell = env::var("SHELL").unwrap_or_else(|_| "/bin/bash".to_string());
        let mut c = CommandBuilder::new(shell);
        c.arg("-i");
        c
    };

    cmd.cwd(&safe_cwd);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");

    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("Failed to spawn PTY shell: {e}"))?;
    drop(pair.slave);

    let pid = child.process_id().unwrap_or(0);
    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("Failed to clone PTY reader: {e}"))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|e| format!("Failed to acquire PTY writer: {e}"))?;

    let managed = ManagedPtySession {
        pid,
        cwd: safe_cwd.clone(),
        master: pair.master,
        writer,
        child,
    };

    if let Ok(mut map) = sessions.lock() {
        if let Some(mut old) = map.remove(task_id) {
            let _ = old.child.kill();
            let _ = old.child.wait();
        }
        map.insert(task_id.to_string(), managed);
    }

    let tid_reader = task_id.to_string();
    let out_reader = Arc::clone(&out);
    let sessions_reader = Arc::clone(&sessions);
    thread::spawn(move || {
        let mut buf = [0u8; 4096];
        let mut pending = Vec::<u8>::new();
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    pending.extend_from_slice(&buf[..n]);
                    let chunk = match std::str::from_utf8(&pending) {
                        Ok(valid) => {
                            let s = valid.to_string();
                            pending.clear();
                            s
                        }
                        Err(err) => {
                            let valid_up_to = err.valid_up_to();
                            if valid_up_to > 0 {
                                let s = String::from_utf8_lossy(&pending[..valid_up_to]).to_string();
                                pending.drain(..valid_up_to);
                                s
                            } else if err.error_len().is_some() {
                                let s = String::from_utf8_lossy(&pending).to_string();
                                pending.clear();
                                s
                            } else {
                                continue;
                            }
                        }
                    };
                    if !chunk.is_empty() {
                        emit(
                            &out_reader,
                            json!({
                                "event": "output",
                                "taskId": tid_reader,
                                "data": chunk
                            }),
                        );
                    }
                }
            }
        }

        let mut exit_code: i32 = 0;
        if let Ok(mut map) = sessions_reader.lock() {
            if let Some(sess) = map.get_mut(&tid_reader) {
                if let Ok(status) = sess.child.wait() {
                    exit_code = status.exit_code() as i32;
                }
            }
            map.remove(&tid_reader);
        }
        emit(
            &out_reader,
            json!({
                "event": "exit",
                "taskId": tid_reader,
                "code": exit_code
            }),
        );
    });

    Ok((pid, safe_cwd))
}

fn main() {
    if env::args().any(|a| a == "--smoke-test") {
        println!(
            "{}",
            json!({
                "ok": true,
                "mode": "rust-pty",
                "pty": true,
                "hostPid": std::process::id(),
                "platform": env::consts::OS
            })
        );
        return;
    }

    let out = Arc::new(Mutex::new(io::BufWriter::new(io::stdout())));
    let sessions: Arc<Mutex<HashMap<String, ManagedPtySession>>> =
        Arc::new(Mutex::new(HashMap::new()));

    emit(
        &out,
        json!({
            "event": "ready",
            "hostPid": std::process::id(),
            "pty": true,
            "platform": env::consts::OS
        }),
    );

    let stdin = io::stdin();
    for line_res in stdin.lock().lines() {
        let Ok(line) = line_res else {
            break;
        };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(cmd) = serde_json::from_str::<HostCommand>(trimmed) else {
            continue;
        };

        match cmd.op.as_str() {
            "spawn" => {
                if cmd.task_id.is_empty() {
                    continue;
                }
                match spawn_pty_session(
                    &cmd.task_id,
                    &cmd.cwd,
                    cmd.cols,
                    cmd.rows,
                    Arc::clone(&out),
                    Arc::clone(&sessions),
                ) {
                    Ok((pid, cwd)) => emit(
                        &out,
                        json!({
                            "event": "spawned",
                            "taskId": cmd.task_id,
                            "pid": pid,
                            "cwd": cwd,
                            "pty": true
                        }),
                    ),
                    Err(err) => emit(
                        &out,
                        json!({
                            "event": "error",
                            "taskId": cmd.task_id,
                            "message": err
                        }),
                    ),
                }
            }
            "write" => {
                if let Ok(mut map) = sessions.lock() {
                    if let Some(sess) = map.get_mut(&cmd.task_id) {
                        let _ = sess.writer.write_all(cmd.data.as_bytes());
                        let _ = sess.writer.flush();
                    }
                }
            }
            "resize" => {
                if let Ok(map) = sessions.lock() {
                    if let Some(sess) = map.get(&cmd.task_id) {
                        let _ = sess.master.resize(clamp_size(cmd.cols, cmd.rows));
                    }
                }
            }
            "kill" => {
                if let Ok(mut map) = sessions.lock() {
                    if let Some(mut sess) = map.remove(&cmd.task_id) {
                        let _ = sess.child.kill();
                        let _ = sess.child.wait();
                    }
                }
            }
            "list" => {
                let items: Vec<Value> = if let Ok(map) = sessions.lock() {
                    map.iter()
                        .map(|(task_id, s)| {
                            json!({
                                "taskId": task_id,
                                "pid": s.pid,
                                "cwd": s.cwd,
                                "pty": true
                            })
                        })
                        .collect()
                } else {
                    Vec::new()
                };
                emit(&out, json!({ "event": "sessions", "items": items }));
            }
            "shutdown" => break,
            _ => {}
        }
    }

    if let Ok(mut map) = sessions.lock() {
        for (_, mut sess) in map.drain() {
            let _ = sess.child.kill();
            let _ = sess.child.wait();
        }
    };
}
