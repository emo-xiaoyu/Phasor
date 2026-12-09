use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::env;
use std::io::{self, BufRead, Read, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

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
}

struct ManagedSession {
    pid: u32,
    cwd: String,
    stdin: ChildStdin,
    child: Child,
}

fn emit(out: &Arc<Mutex<io::BufWriter<io::Stdout>>>, value: Value) {
    if let Ok(mut guard) = out.lock() {
        if let Ok(line) = serde_json::to_string(&value) {
            let _ = writeln!(guard, "{line}");
            let _ = guard.flush();
        }
    }
}

fn spawn_shell_process(cwd: &str) -> io::Result<Child> {
    let safe_cwd = if Path::new(cwd).exists() {
        cwd.to_string()
    } else {
        env::current_dir()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|_| ".".to_string())
    };

    #[cfg(windows)]
    let mut cmd = {
        let mut c = Command::new("powershell.exe");
        c.args([
            "-NoLogo",
            "-NoExit",
            "-Command",
            "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
        ]);
        c.creation_flags(CREATE_NO_WINDOW);
        c
    };

    #[cfg(not(windows))]
    let mut cmd = {
        let shell = env::var("SHELL").unwrap_or_else(|_| "/bin/bash".to_string());
        let mut c = Command::new(shell);
        c.arg("-i");
        c
    };

    cmd.current_dir(safe_cwd)
        .env("TERM", "xterm-256color")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
}

fn pipe_reader<R: Read + Send + 'static>(
    mut reader: R,
    task_id: String,
    out: Arc<Mutex<io::BufWriter<io::Stdout>>>,
) {
    thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let chunk = String::from_utf8_lossy(&buf[..n]).to_string();
                    emit(
                        &out,
                        json!({
                            "event": "output",
                            "taskId": task_id,
                            "data": chunk
                        }),
                    );
                }
            }
        }
    });
}

fn main() {
    if env::args().any(|a| a == "--smoke-test") {
        println!(
            "{}",
            json!({
                "ok": true,
                "mode": "rust-host",
                "hostPid": std::process::id(),
                "platform": env::consts::OS
            })
        );
        return;
    }

    let out = Arc::new(Mutex::new(io::BufWriter::new(io::stdout())));
    let sessions: Arc<Mutex<HashMap<String, ManagedSession>>> =
        Arc::new(Mutex::new(HashMap::new()));

    emit(
        &out,
        json!({
            "event": "ready",
            "hostPid": std::process::id()
        }),
    );

    let stdin = io::stdin();
    for line in stdin.lock().lines() {
        let Ok(raw) = line else { break };
        if raw.trim().is_empty() {
            continue;
        }
        let Ok(cmd) = serde_json::from_str::<HostCommand>(&raw) else {
            continue;
        };

        match cmd.op.as_str() {
            "spawn" => {
                if cmd.task_id.is_empty() {
                    continue;
                }
                let mut map = sessions.lock().unwrap();
                if let Some(existing) = map.get_mut(&cmd.task_id) {
                    if existing.child.try_wait().ok().flatten().is_none() {
                        emit(
                            &out,
                            json!({
                                "event": "spawned",
                                "taskId": cmd.task_id,
                                "pid": existing.pid
                            }),
                        );
                        continue;
                    }
                }
                match spawn_shell_process(&cmd.cwd) {
                    Ok(mut child) => {
                        let pid = child.id();
                        let child_stdin = child.stdin.take();
                        let child_stdout = child.stdout.take();
                        let child_stderr = child.stderr.take();
                        if let Some(stdout) = child_stdout {
                            pipe_reader(stdout, cmd.task_id.clone(), Arc::clone(&out));
                        }
                        if let Some(stderr) = child_stderr {
                            pipe_reader(stderr, cmd.task_id.clone(), Arc::clone(&out));
                        }
                        if let Some(sin) = child_stdin {
                            map.insert(
                                cmd.task_id.clone(),
                                ManagedSession {
                                    pid,
                                    cwd: cmd.cwd.clone(),
                                    stdin: sin,
                                    child,
                                },
                            );
                            emit(
                                &out,
                                json!({
                                    "event": "spawned",
                                    "taskId": cmd.task_id,
                                    "pid": pid
                                }),
                            );
                        }
                    }
                    Err(err) => {
                        emit(
                            &out,
                            json!({
                                "event": "error",
                                "taskId": cmd.task_id,
                                "message": err.to_string()
                            }),
                        );
                    }
                }
            }
            "write" => {
                let mut map = sessions.lock().unwrap();
                if let Some(sess) = map.get_mut(&cmd.task_id) {
                    let _ = sess.stdin.write_all(cmd.data.as_bytes());
                    let _ = sess.stdin.flush();
                }
            }
            "kill" => {
                let mut map = sessions.lock().unwrap();
                if let Some(mut sess) = map.remove(&cmd.task_id) {
                    let _ = sess.child.kill();
                    let _ = sess.child.wait();
                    emit(
                        &out,
                        json!({
                            "event": "exit",
                            "taskId": cmd.task_id,
                            "code": 0
                        }),
                    );
                }
            }
            "list" => {
                let mut map = sessions.lock().unwrap();
                map.retain(|_, s| s.child.try_wait().ok().flatten().is_none());
                let items: Vec<Value> = map
                    .iter()
                    .map(|(tid, s)| json!({ "taskId": tid, "pid": s.pid, "cwd": s.cwd }))
                    .collect();
                emit(&out, json!({ "event": "sessions", "sessions": items }));
            }
            _ => {}
        }
    }

    let mut map = sessions.lock().unwrap();
    for (_, mut sess) in map.drain() {
        let _ = sess.child.kill();
    }
}
