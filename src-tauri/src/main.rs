#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::collections::HashSet;
use serde_json::Value;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};

struct Sidecar {
    stdin: Mutex<Option<ChildStdin>>,
    child: Mutex<Option<Child>>,
    shutting_down: AtomicBool,
    running_services: Mutex<HashSet<String>>,
}

fn build_tray_menu(app: &tauri::AppHandle, count: usize) -> tauri::Result<Menu<tauri::Wry>> {
    let status = MenuItem::with_id(
        app,
        "status",
        format!("运行中服务: {count}"),
        false,
        None::<&str>,
    )?;
    let show = MenuItem::with_id(app, "show", "显示 ServBase", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    Menu::with_items(app, &[&status, &show, &quit])
}

fn update_service_tooltip(app: &tauri::AppHandle) {
    let count = app
        .state::<Sidecar>()
        .running_services
        .lock()
        .map(|set| set.len())
        .unwrap_or(0);
    let text = if count == 0 {
        "ServBase".to_string()
    } else {
        format!("ServBase · {} 个服务运行中", count)
    };
    eprintln!("[servbase] tray tooltip -> {text}");
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(text));
        if let Ok(menu) = build_tray_menu(app, count) {
            eprintln!("[servbase] tray menu -> {count}");
            let _ = tray.set_menu(Some(menu));
        }
    }
}

#[derive(Clone, Serialize)]
struct IpcPayload {
    command: String,
    key: String,
    args: Vec<Value>,
}

fn write_sidecar_line(state: &Sidecar, value: Value) -> Result<(), String> {
    let mut guard = state.stdin.lock().map_err(|e| e.to_string())?;
    let stdin = guard.as_mut().ok_or("sidecar not running")?;
    writeln!(stdin, "{}", value).map_err(|e| e.to_string())?;
    stdin.flush().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn webview_ready(state: tauri::State<'_, Sidecar>) -> Result<(), String> {
    write_sidecar_line(&state, serde_json::json!({"t": "webview-ready"}))
}

#[tauri::command]
fn ipc_send(
    state: tauri::State<'_, Sidecar>,
    command: String,
    key: String,
    args: Vec<Value>,
) -> Result<(), String> {
    write_sidecar_line(
        &state,
        serde_json::json!({"t": "cmd", "command": command, "key": key, "args": args}),
    )
}

#[tauri::command]
fn window_minimize(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.minimize();
    }
}

#[tauri::command]
fn window_toggle_maximize(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_maximized().unwrap_or(false) {
            let _ = window.unmaximize();
        } else {
            let _ = window.maximize();
        }
    }
}

#[tauri::command]
fn window_close(app: tauri::AppHandle) {
    request_shutdown(&app);
}

fn sidecar_script() -> PathBuf {
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    manifest.join("../sidecar/dist/sidecar.cjs")
}

fn strip_verbatim(path: PathBuf) -> PathBuf {
    let text = path.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    if let Some(rest) = text.strip_prefix(r"\\?\") {
        return PathBuf::from(rest);
    }
    path
}

fn spawn_sidecar(app: tauri::AppHandle) -> Result<(ChildStdin, Child), String> {
    let mut cmd;
    if cfg!(debug_assertions) {
        let script = std::env::var("SERVBASE_SIDECAR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| sidecar_script());
        if !script.exists() {
            return Err(format!("sidecar script not found: {}", script.display()));
        }
        cmd = Command::new("node");
        cmd.arg(&script);
    } else {
        let resources = strip_verbatim(
            app.path()
                .resource_dir()
                .map_err(|e| format!("resolve resource dir failed: {e}"))?,
        );
        let node = if cfg!(windows) {
            resources.join("runtime/node.exe")
        } else {
            PathBuf::from("node")
        };
        let script = resources.join("runtime/sidecar.cjs");
        if !script.exists() {
            return Err(format!("sidecar script not found: {}", script.display()));
        }
        cmd = Command::new(node);
        cmd.arg(&script)
            .env("SERVBASE_ROOT", resources.join("app"))
            .env("SERVBASE_STATIC", resources.join("app/dist/electron/static"))
            .env("NODE_ENV", "production");
    }
    cmd.env("SERVBASE_VERSION", app.package_info().version.to_string())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("spawn sidecar failed: {e}"))?;
    let stdin = child.stdin.take().ok_or("sidecar stdin missing")?;
    let stdout = child.stdout.take().ok_or("sidecar stdout missing")?;

    let reader_app = app.clone();
    std::thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines() {
            let Ok(line) = line else { break };
            if line.trim().is_empty() {
                continue;
            }
            let Ok(value) = serde_json::from_str::<Value>(&line) else {
                eprintln!("[servbase][sidecar] non-json line: {line}");
                continue;
            };
            match value.get("t").and_then(|v| v.as_str()) {
                Some("reply") => {
                    let args = value
                        .get("args")
                        .and_then(|v| v.as_array())
                        .cloned()
                        .unwrap_or_else(|| {
                            vec![value.get("info").cloned().unwrap_or(Value::Null)]
                        });
                    let payload = IpcPayload {
                        command: value
                            .get("command")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string(),
                        key: value
                            .get("key")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string(),
                        args,
                    };
                    let _ = reader_app.emit("ipc://from-main", payload);
                }
                Some("event") => {
                    if value.get("command").and_then(|v| v.as_str()) == Some("APP-MCP-Notify") {
                        let body = value
                            .get("args")
                            .and_then(|v| v.as_array())
                            .and_then(|items| items.first())
                            .cloned()
                            .unwrap_or(Value::Null);
                        if body.get("type").and_then(|v| v.as_str())
                            == Some("service-status-changed")
                        {
                            if let Some(flag) = body.get("flag").and_then(|v| v.as_str()) {
                                let running = body
                                    .get("instances")
                                    .and_then(|v| v.as_array())
                                    .map(|items| !items.is_empty())
                                    .unwrap_or(false);
                                let state = reader_app.state::<Sidecar>();
                                if let Ok(mut set) = state.running_services.lock() {
                                    if running {
                                        set.insert(flag.to_string());
                                    } else {
                                        set.remove(flag);
                                    }
                                }
                                update_service_tooltip(&reader_app);
                            }
                        }
                    }
                    let payload = IpcPayload {
                        command: value
                            .get("command")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string(),
                        key: value
                            .get("key")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string(),
                        args: value
                            .get("args")
                            .and_then(|v| v.as_array())
                            .cloned()
                            .unwrap_or_default(),
                    };
                    eprintln!("[servbase] forwarding event {}", payload.key);
                    let _ = reader_app.emit("ipc://from-main", payload);
                }
                Some("log") => eprintln!(
                    "[servbase][sidecar] {}",
                    value.get("msg").and_then(|v| v.as_str()).unwrap_or_default()
                ),
                _ => {}
            }
        }
        let _ = reader_app.emit("ipc://sidecar-exit", ());
    });

    Ok((stdin, child))
}

fn request_shutdown(app: &tauri::AppHandle) {
    let state = app.state::<Sidecar>();
    if state.shutting_down.swap(true, Ordering::SeqCst) {
        return;
    }
    eprintln!("[servbase] shutdown requested");
    let _ = write_sidecar_line(&state, serde_json::json!({"t": "shutdown"}));

    let app = app.clone();
    std::thread::spawn(move || {
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(20);
        loop {
            let exited = {
                let state = app.state::<Sidecar>();
                let mut guard = state.child.lock().unwrap();
                match guard.as_mut() {
                    Some(child) => match child.try_wait() {
                        Ok(Some(_)) => true,
                        Ok(None) => false,
                        Err(_) => true,
                    },
                    None => true,
                }
            };
            if exited {
                break;
            }
            if std::time::Instant::now() >= deadline {
                let state = app.state::<Sidecar>();
                if let Some(child) = state.child.lock().unwrap().as_mut() {
                    let _ = child.kill();
                }
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(150));
        }
        eprintln!("[servbase] sidecar stopped, exiting");
        app.exit(0);
    });
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let menu = build_tray_menu(app.handle(), 0)?;

    let icon = app
        .default_window_icon()
        .cloned()
        .map(Ok)
        .unwrap_or_else(|| tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png")))?;

    TrayIconBuilder::with_id("main")
        .icon(icon)
        .tooltip("ServBase")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "quit" => request_shutdown(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|_app, _argv, _cwd| {}))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(Sidecar {
            stdin: Mutex::new(None),
            child: Mutex::new(None),
            shutting_down: AtomicBool::new(false),
            running_services: Mutex::new(HashSet::new()),
        })
        .invoke_handler(tauri::generate_handler![
            ipc_send,
            webview_ready,
            window_minimize,
            window_toggle_maximize,
            window_close
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                request_shutdown(window.app_handle());
            }
        })
        .setup(|app| {
            setup_tray(app)?;
            #[cfg(debug_assertions)]
            {
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }
            match spawn_sidecar(app.handle().clone()) {
                Ok((stdin, child)) => {
                    let state = app.state::<Sidecar>();
                    *state.stdin.lock().unwrap() = Some(stdin);
                    *state.child.lock().unwrap() = Some(child);
                    // WebView 可能早于 sidecar 就绪：补发一次 ready 握手机。
                    let _ = write_sidecar_line(&state, serde_json::json!({"t": "webview-ready"}));
                }
                Err(err) => eprintln!("[servbase] sidecar startup failed: {err}"),
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running ServBase");
}
