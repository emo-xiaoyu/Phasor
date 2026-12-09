use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::env;
use std::io::{self, Write};
use std::path::Path;
use std::thread;
use std::time::Duration;
use sysinfo::{Disks, Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProcessSample {
    pid: u32,
    parent_pid: Option<u32>,
    name: String,
    cpu_percent: f32,
    memory_bytes: u64,
    command: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ResourceReport {
    cpu_cores: usize,
    cpu_percent: f32,
    load_avg: [f64; 3],
    memory_total_bytes: u64,
    memory_used_bytes: u64,
    disk_path: String,
    disk_total_bytes: u64,
    disk_free_bytes: u64,
    daemon_cpu_percent: f32,
    daemon_memory_bytes: u64,
    processes: Vec<ProcessSample>,
}

struct CliArgs {
    interval_ms: u64,
    disk_path: String,
    daemon_pid: Option<u32>,
    once: bool,
}

fn parse_args() -> CliArgs {
    let mut interval_ms: u64 = 2000;
    let mut disk_path = env::current_dir()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|_| ".".to_string());
    let mut daemon_pid: Option<u32> = None;
    let mut once = false;

    let args: Vec<String> = env::args().collect();
    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--interval-ms" => {
                if let Some(val) = args.get(i + 1) {
                    if let Ok(ms) = val.parse::<u64>() {
                        interval_ms = ms.clamp(500, 30_000);
                    }
                    i += 1;
                }
            }
            "--disk-path" => {
                if let Some(val) = args.get(i + 1) {
                    disk_path = val.clone();
                    i += 1;
                }
            }
            "--daemon-pid" => {
                if let Some(val) = args.get(i + 1) {
                    daemon_pid = val.parse::<u32>().ok();
                    i += 1;
                }
            }
            "--once" => {
                once = true;
            }
            _ => {}
        }
        i += 1;
    }

    CliArgs {
        interval_ms,
        disk_path,
        daemon_pid,
        once,
    }
}

fn find_disk_metrics(disks: &Disks, target_path: &str) -> (String, u64, u64) {
    let normalized = Path::new(target_path);
    let target_str = normalized.to_string_lossy().to_lowercase();
    let mut best_match: Option<(usize, String, u64, u64)> = None;

    for disk in disks.list() {
        let mount = disk.mount_point().to_string_lossy().to_string();
        let mount_lower = mount.to_lowercase();
        if target_str.starts_with(&mount_lower) {
            let score = mount_lower.len();
            let replace = best_match.as_ref().map_or(true, |b| score > b.0);
            if replace {
                best_match = Some((
                    score,
                    mount,
                    disk.total_space(),
                    disk.available_space(),
                ));
            }
        }
    }

    if let Some((_, mount, total, free)) = best_match {
        return (mount, total, free);
    }

    if let Some(first) = disks.list().first() {
        return (
            first.mount_point().to_string_lossy().to_string(),
            first.total_space(),
            first.available_space(),
        );
    }

    (target_path.to_string(), 0, 0)
}

fn collect_descendants(root_pid: u32, children_map: &HashMap<u32, Vec<u32>>) -> HashSet<u32> {
    let mut visited = HashSet::new();
    let mut stack = vec![root_pid];
    while let Some(pid) = stack.pop() {
        if !visited.insert(pid) {
            continue;
        }
        if let Some(children) = children_map.get(&pid) {
            for &child in children {
                stack.push(child);
            }
        }
    }
    visited
}

fn round1(v: f32) -> f32 {
    (v * 10.0).round() / 10.0
}

fn sample_once(sys: &mut System, disks: &mut Disks, args: &CliArgs) -> ResourceReport {
    sys.refresh_cpu_usage();
    sys.refresh_memory();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing()
            .with_cpu()
            .with_memory()
            .with_cmd(UpdateKind::OnlyIfNotSet),
    );
    disks.refresh(true);

    let cpu_cores = sys.cpus().len().max(1);
    let cpu_percent = round1(sys.global_cpu_usage().clamp(0.0, 100.0));
    let load = System::load_average();
    let load_avg = [
        (load.one * 100.0).round() / 100.0,
        (load.five * 100.0).round() / 100.0,
        (load.fifteen * 100.0).round() / 100.0,
    ];

    let memory_total_bytes = sys.total_memory();
    let memory_used_bytes = sys.used_memory();
    let (disk_path, disk_total_bytes, disk_free_bytes) = find_disk_metrics(disks, &args.disk_path);

    let mut children_map: HashMap<u32, Vec<u32>> = HashMap::new();
    let mut all_samples: Vec<ProcessSample> = Vec::new();
    let mut daemon_cpu_percent: f32 = 0.0;
    let mut daemon_memory_bytes: u64 = 0;

    let core_divisor = cpu_cores as f32;

    for (pid, proc_) in sys.processes() {
        let pid_u32 = pid.as_u32();
        let parent_pid = proc_.parent().map(Pid::as_u32);
        if let Some(ppid) = parent_pid {
            children_map.entry(ppid).or_default().push(pid_u32);
        }

        let normalized_cpu = round1((proc_.cpu_usage() / core_divisor).clamp(0.0, 100.0));
        let mem = proc_.memory();

        if args.daemon_pid == Some(pid_u32) {
            daemon_cpu_percent = normalized_cpu;
            daemon_memory_bytes = mem;
        }

        let cmd_str = proc_
            .cmd()
            .iter()
            .map(|s| s.to_string_lossy())
            .collect::<Vec<_>>()
            .join(" ");
        let truncated_cmd = if cmd_str.len() > 240 {
            format!("{}...", &cmd_str[..240])
        } else {
            cmd_str
        };

        all_samples.push(ProcessSample {
            pid: pid_u32,
            parent_pid,
            name: proc_.name().to_string_lossy().to_string(),
            cpu_percent: normalized_cpu,
            memory_bytes: mem,
            command: truncated_cmd,
        });
    }

    let daemon_tree: HashSet<u32> = args
        .daemon_pid
        .map(|root| collect_descendants(root, &children_map))
        .unwrap_or_default();

    all_samples.sort_by(|a, b| {
        b.memory_bytes
            .cmp(&a.memory_bytes)
            .then_with(|| b.cpu_percent.total_cmp(&a.cpu_percent))
    });

    let mut included = HashSet::new();
    let mut selected: Vec<ProcessSample> = Vec::new();

    for sample in all_samples.iter() {
        if daemon_tree.contains(&sample.pid) {
            included.insert(sample.pid);
            selected.push(ProcessSample {
                pid: sample.pid,
                parent_pid: sample.parent_pid,
                name: sample.name.clone(),
                cpu_percent: sample.cpu_percent,
                memory_bytes: sample.memory_bytes,
                command: sample.command.clone(),
            });
        }
    }

    let mut top_added = 0usize;
    for sample in all_samples {
        if included.contains(&sample.pid) {
            continue;
        }
        if top_added >= 20 {
            break;
        }
        top_added += 1;
        selected.push(sample);
    }

    ResourceReport {
        cpu_cores,
        cpu_percent,
        load_avg,
        memory_total_bytes,
        memory_used_bytes,
        disk_path,
        disk_total_bytes,
        disk_free_bytes,
        daemon_cpu_percent,
        daemon_memory_bytes,
        processes: selected,
    }
}

fn main() {
    let args = parse_args();
    let mut sys = System::new();
    let mut disks = Disks::new_with_refreshed_list();

    // Prime CPU counters with a short initial refresh window.
    sys.refresh_cpu_usage();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_cpu().with_memory(),
    );
    thread::sleep(Duration::from_millis(250));

    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    loop {
        let report = sample_once(&mut sys, &mut disks, &args);
        if let Ok(line) = serde_json::to_string(&report) {
            if writeln!(out, "{line}").is_err() || out.flush().is_err() {
                break;
            }
        }
        if args.once {
            break;
        }
        thread::sleep(Duration::from_millis(args.interval_ms));
    }
}
