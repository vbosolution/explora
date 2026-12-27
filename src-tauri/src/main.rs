#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod fsops;

use fsops::{msg, tr, Entry, Outcome, Policy, Progress};
use serde::Serialize;
use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

// Dùng cfg!() thay cho #[cfg] để nhánh macOS vẫn được trình biên dịch kiểm tra ở mọi nền tảng.
const MAC: bool = cfg!(target_os = "macos");
type Res<T> = Result<T, String>;

#[derive(Default)]
struct App {
    jobs: Mutex<HashMap<u64, Arc<Progress>>>,
    search: AtomicU64,
}

#[derive(Serialize)]
struct Place {
    id: String,
    name: String,
    path: String,
}

#[derive(Serialize)]
struct Volume {
    name: String,
    path: String,
    total: u64,
    free: u64,
    ejectable: bool,
}

fn home() -> PathBuf {
    PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/".into()))
}

fn run(cmd: &str, args: &[&str]) -> Res<()> {
    let o = Command::new(cmd).args(args).output().map_err(|e| msg(&e))?;
    if o.status.success() {
        return Ok(());
    }
    let err = String::from_utf8_lossy(&o.stderr).trim().to_string();
    Err(if err.is_empty() { format!("{} {cmd}", tr("Lệnh không thành công:", "Command failed:")) } else { err })
}

#[tauri::command]
fn set_lang(en: bool) {
    fsops::set_english(en);
}

#[tauri::command]
fn places() -> Vec<Place> {
    let h = home();
    let mut v = vec![Place { id: "home".into(), name: tr("Trang chủ", "Home").into(), path: h.to_string_lossy().into() }];
    for (id, name, dir) in [
        ("desktop", tr("Màn hình nền", "Desktop"), "Desktop"),
        ("downloads", tr("Tải về", "Downloads"), "Downloads"),
        ("documents", tr("Tài liệu", "Documents"), "Documents"),
        ("pictures", tr("Hình ảnh", "Pictures"), "Pictures"),
        ("music", tr("Nhạc", "Music"), "Music"),
        ("movies", tr("Phim", "Movies"), "Movies"),
    ] {
        let p = h.join(dir);
        if p.is_dir() {
            v.push(Place { id: id.into(), name: name.into(), path: p.to_string_lossy().into() });
        }
    }
    if Path::new("/Applications").is_dir() {
        v.push(Place { id: "apps".into(), name: tr("Ứng dụng", "Applications").into(), path: "/Applications".into() });
    }
    v
}

/// (tổng, còn trống) tính bằng byte.
fn disk(path: &str) -> (u64, u64) {
    let Ok(o) = Command::new("df").args(["-Pk", path]).output() else { return (0, 0) };
    let s = String::from_utf8_lossy(&o.stdout).into_owned();
    let t: Vec<&str> = s.lines().nth(1).unwrap_or("").split_whitespace().collect();
    // Tên thiết bị có thể có dấu cách nên lấy mốc từ cột phần trăm.
    match t.iter().position(|x| x.ends_with('%')) {
        Some(i) if i >= 3 => {
            let kb = |k: usize| t[k].parse::<u64>().unwrap_or(0) * 1024;
            (kb(i - 3), kb(i - 1))
        }
        _ => (0, 0),
    }
}

#[tauri::command(async)]
fn volumes() -> Vec<Volume> {
    let mut root = if MAC { "Macintosh HD".to_string() } else { tr("Ổ hệ thống", "System disk").to_string() };
    let mut out = vec![];
    if let Ok(rd) = std::fs::read_dir("/Volumes") {
        for d in rd.flatten() {
            let (p, name) = (d.path(), d.file_name().to_string_lossy().into_owned());
            if name.starts_with('.') {
                continue;
            }
            if std::fs::read_link(&p).is_ok_and(|l| l == Path::new("/")) {
                root = name; // ổ khởi động là symlink trỏ về /
                continue;
            }
            let path = p.to_string_lossy().into_owned();
            let (total, free) = disk(&path);
            out.push(Volume { name, path, total, free, ejectable: true });
        }
    }
    let (total, free) = disk("/");
    out.insert(0, Volume { name: root, path: "/".into(), total, free, ejectable: false });
    out
}

#[tauri::command(async)]
fn list_dir(path: PathBuf, hidden: bool) -> Res<Vec<Entry>> {
    fsops::list(&path, hidden).map_err(|e| msg(&e))
}

/// Thời điểm thư mục thay đổi, để tự làm mới.
#[tauri::command(async)]
fn dir_stamp(path: PathBuf) -> Option<u64> {
    fsops::entry(&path).ok()?.modified
}

/// Hiểu đường dẫn người dùng gõ: ~, đường dẫn tương đối, file:// và đường dẫn có ngoặc kép.
#[tauri::command(async)]
fn resolve(input: String, base: PathBuf) -> Res<Entry> {
    let s = input.trim().trim_matches('"').trim_matches('\'');
    let s = s.strip_prefix("file://").unwrap_or(s);
    let p = if s == "~" {
        home()
    } else if let Some(r) = s.strip_prefix("~/") {
        home().join(r)
    } else {
        base.join(s)
    };
    let mut clean = PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::ParentDir => {
                clean.pop();
            }
            std::path::Component::CurDir => {}
            c => clean.push(c),
        }
    }
    fsops::entry(&clean).map_err(|e| msg(&e))
}

#[tauri::command(async)]
fn create(dir: PathBuf, name: String, folder: bool) -> Res<String> {
    fsops::valid_name(&name)?;
    let p = fsops::free_path(&dir, &name, folder);
    if folder {
        std::fs::create_dir(&p).map_err(|e| msg(&e))?;
    } else {
        std::fs::File::create_new(&p).map_err(|e| msg(&e))?;
    }
    Ok(p.to_string_lossy().into())
}

#[tauri::command(async)]
fn rename(path: PathBuf, name: String) -> Res<String> {
    fsops::rename(&path, &name).map(|p| p.to_string_lossy().into())
}

#[tauri::command(async)]
fn rename_many(items: Vec<(PathBuf, String)>) -> Res<Vec<PathBuf>> {
    fsops::rename_many(&items)
}

#[tauri::command(async)]
fn trash_paths(paths: Vec<PathBuf>) -> Outcome {
    let mut o = Outcome::default();
    for p in paths {
        if p == home() || p.parent().is_none() {
            o.errors.push(tr("Không thể xóa thư mục này.", "This folder cannot be deleted.").into());
        } else if let Err(e) = fsops::trash_one(&p) {
            o.errors.push(format!("{}: {e}", p.file_name().unwrap_or_default().to_string_lossy()));
        }
    }
    o
}

#[tauri::command(async)]
fn conflicts(paths: Vec<PathBuf>, dest: PathBuf) -> Vec<String> {
    fsops::conflicts(&paths, &dest)
}

#[tauri::command(async)]
fn transfer(app: AppHandle, st: State<App>, id: u64, paths: Vec<PathBuf>, dest: PathBuf, mv: bool, policy: String) -> Outcome {
    let policy = match policy.as_str() {
        "replace" => Policy::Replace,
        "keep" => Policy::Keep,
        _ => Policy::Skip,
    };
    let pr = Arc::new(Progress::default());
    st.jobs.lock().unwrap().insert(id, pr.clone());
    let end = Arc::new(AtomicBool::new(false));
    let (p2, e2, src2) = (pr.clone(), end.clone(), paths.clone());
    let watcher = std::thread::spawn(move || {
        let total: u64 = src2.iter().map(|p| fsops::tree_size(p, &e2).0).sum();
        p2.total.store(total, Ordering::Relaxed);
        while !e2.load(Ordering::Relaxed) {
            let cur = p2.current.lock().unwrap().clone();
            let part = cur.as_ref().and_then(|p| std::fs::metadata(p).ok()).map_or(0, |m| m.len());
            let done = (p2.done.load(Ordering::Relaxed) + part).min(total);
            let _ = app.emit("job", serde_json::json!({ "id": id, "done": done, "total": total }));
            std::thread::sleep(Duration::from_millis(200));
        }
    });
    let out = fsops::transfer(&paths, &dest, mv, policy, &pr);
    end.store(true, Ordering::Relaxed);
    let _ = watcher.join();
    st.jobs.lock().unwrap().remove(&id);
    out
}

#[tauri::command]
fn cancel_job(st: State<App>, id: u64) {
    if let Some(p) = st.jobs.lock().unwrap().get(&id) {
        p.cancel.store(true, Ordering::Relaxed);
    }
}

#[tauri::command(async)]
fn search(app: AppHandle, st: State<App>, id: u64, root: PathBuf, query: String, hidden: bool) -> bool {
    st.search.store(id, Ordering::SeqCst);
    fsops::search(&root, &query, hidden, || st.search.load(Ordering::Relaxed) != id, |items| {
        let _ = app.emit("found", serde_json::json!({ "id": id, "items": items }));
    })
}

#[tauri::command]
fn cancel_search(st: State<App>) {
    st.search.store(0, Ordering::SeqCst);
}

#[derive(Serialize)]
struct Size {
    bytes: u64,
    count: u64,
}

#[tauri::command(async)]
fn total_size(paths: Vec<PathBuf>) -> Size {
    let never = AtomicBool::new(false);
    paths.iter().fold(Size { bytes: 0, count: 0 }, |a, p| {
        let (b, c) = fsops::tree_size(p, &never);
        Size { bytes: a.bytes + b, count: a.count + c }
    })
}

#[tauri::command(async)]
fn open_path(path: String) -> Res<()> {
    run(if MAC { "open" } else { "xdg-open" }, &[&path])
}

#[tauri::command(async)]
fn reveal(path: String) -> Res<()> {
    run("open", &["-R", &path])
}

#[tauri::command(async)]
fn terminal(dir: String) -> Res<()> {
    run("open", &["-a", "Terminal", &dir])
}

#[tauri::command(async)]
fn eject(path: String) -> Res<()> {
    if Path::new(&path).parent() != Some(Path::new("/Volumes")) {
        return Err(tr("Không thể tháo ổ này.", "This disk cannot be ejected.").into());
    }
    run("diskutil", &["eject", &path])
}

/// Xem nhanh như phím cách trong Finder. Lệnh chạy tới khi đóng cửa sổ xem.
#[tauri::command(async)]
fn quick_look(path: String) -> Res<()> {
    let mut c = Command::new("qlmanage")
        .args(["-p", &path])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| msg(&e))?;
    std::thread::spawn(move || c.wait());
    Ok(())
}

#[tauri::command(async)]
fn copy_text(text: String) -> Res<()> {
    let mut c = Command::new("pbcopy")
        .env("LC_CTYPE", "UTF-8") // app mở từ Finder không có locale, thiếu dòng này là hỏng dấu tiếng Việt
        .stdin(Stdio::piped())
        .spawn()
        .map_err(|e| msg(&e))?;
    c.stdin.take().unwrap().write_all(text.as_bytes()).map_err(|e| msg(&e))?;
    c.wait().map_err(|e| msg(&e))?;
    Ok(())
}

#[tauri::command(async)]
fn open_special(what: String) -> Res<()> {
    match what.as_str() {
        "trash" => run("open", &[&home().join(".Trash").to_string_lossy()]),
        "privacy" => run("open", &["x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"]),
        _ => Err(tr("Không hỗ trợ.", "Not supported.").into()),
    }
}

/// Menu riêng, cố ý bỏ "Close Window" để ⌘W đóng tab thay vì đóng cả cửa sổ.
fn mac_menu(h: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, PredefinedMenuItem as P, Submenu};
    let app = Submenu::with_items(h, "Explora", true, &[
        &P::about(h, None, None)?,
        &P::separator(h)?,
        &P::hide(h, None)?,
        &P::hide_others(h, None)?,
        &P::show_all(h, None)?,
        &P::separator(h)?,
        &P::quit(h, None)?,
    ])?;
    let edit = Submenu::with_items(h, "Edit", true, &[
        &P::undo(h, None)?,
        &P::redo(h, None)?,
        &P::separator(h)?,
        &P::cut(h, None)?,
        &P::copy(h, None)?,
        &P::paste(h, None)?,
        &P::select_all(h, None)?,
    ])?;
    let win = Submenu::with_items(h, "Window", true, &[&P::minimize(h, None)?, &P::maximize(h, None)?, &P::fullscreen(h, None)?])?;
    Menu::with_items(h, &[&app, &edit, &win])
}

fn main() {
    tauri::Builder::default()
        .manage(App::default())
        .setup(|app| {
            if MAC {
                app.set_menu(mac_menu(app.handle())?)?;
            }
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            set_lang, places, volumes, list_dir, dir_stamp, resolve, create, rename, rename_many, trash_paths, conflicts, transfer,
            cancel_job, search, cancel_search, total_size, open_path, reveal, terminal, eject, quick_look,
            copy_text, open_special
        ])
        .run(tauri::generate_context!())
        .expect("không khởi động được Explora");
}
