//! Phần xử lý file thuần Rust, không phụ thuộc giao diện nên test riêng được.
use serde::Serialize;
use std::collections::{HashSet, VecDeque};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, UNIX_EPOCH};
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

/// Thư mục mà macOS coi như một file duy nhất.
const PACKAGES: &[&str] = &[
    "app", "bundle", "photoslibrary", "rtfd", "xcodeproj", "xcworkspace", "plugin", "kext",
    "prefpane", "logicx", "band", "fcpbundle", "pkg", "mpkg", "playground", "musiclibrary",
    "tvlibrary", "pages", "numbers", "key", "component", "vst", "vst3", "saver", "workflow",
];

#[derive(Serialize, Clone, Debug)]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_package: bool,
    pub is_symlink: bool,
    pub hidden: bool,
    pub size: u64,
    pub modified: Option<u64>,
}

static ENGLISH: AtomicBool = AtomicBool::new(false);

pub fn set_english(on: bool) {
    ENGLISH.store(on, Ordering::Relaxed);
}

pub fn tr(vi: &'static str, en: &'static str) -> &'static str {
    if ENGLISH.load(Ordering::Relaxed) { en } else { vi }
}

pub fn msg(e: &io::Error) -> String {
    match e.kind() {
        // Giao diện nhận ra tiền tố này để hướng dẫn cấp Full Disk Access.
        io::ErrorKind::PermissionDenied => tr("[quyen] macOS không cho phép truy cập mục này.", "[quyen] macOS did not allow access to this item.").into(),
        io::ErrorKind::NotFound => tr("Không tìm thấy mục này. Có thể nó đã bị xóa hoặc di chuyển.", "Item not found. It may have been deleted or moved.").into(),
        io::ErrorKind::AlreadyExists => tr("Đã có một mục trùng tên ở đây.", "An item with this name already exists here.").into(),
        io::ErrorKind::StorageFull => tr("Ổ đĩa đã đầy.", "The disk is full.").into(),
        io::ErrorKind::ReadOnlyFilesystem => tr("Ổ đĩa này chỉ cho đọc.", "This disk is read-only.").into(),
        _ => e.to_string(),
    }
}

fn millis(m: &fs::Metadata) -> Option<u64> {
    let d = m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(d.as_millis() as u64)
}

#[cfg(target_os = "macos")]
fn flag_hidden(m: &fs::Metadata) -> bool {
    use std::os::macos::fs::MetadataExt;
    m.st_flags() & 0x8000 != 0 // UF_HIDDEN, ví dụ ~/Library
}
#[cfg(not(target_os = "macos"))]
fn flag_hidden(_: &fs::Metadata) -> bool {
    false
}

fn exists(p: &Path) -> bool {
    fs::symlink_metadata(p).is_ok() // tính cả symlink hỏng
}

pub fn entry(path: &Path) -> io::Result<Entry> {
    let lm = fs::symlink_metadata(path)?;
    let is_symlink = lm.file_type().is_symlink();
    let m = if is_symlink { fs::metadata(path).unwrap_or_else(|_| lm.clone()) } else { lm.clone() };
    let name = path.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "/".into());
    let is_dir = m.is_dir();
    let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    Ok(Entry {
        hidden: name.starts_with('.') || flag_hidden(&lm),
        is_package: is_dir && PACKAGES.contains(&ext.as_str()),
        path: path.to_string_lossy().into_owned(),
        size: if is_dir { 0 } else { m.len() },
        modified: millis(&m),
        name,
        is_dir,
        is_symlink,
    })
}

pub fn list(dir: &Path, hidden: bool) -> io::Result<Vec<Entry>> {
    let mut out = Vec::new();
    for d in fs::read_dir(dir)? {
        let Ok(d) = d else { continue };
        // File có thể biến mất giữa chừng: bỏ qua thay vì báo lỗi cả thư mục.
        if let Ok(e) = entry(&d.path()) {
            if hidden || !e.hidden {
                out.push(e);
            }
        }
    }
    Ok(out)
}

pub fn valid_name(name: &str) -> Result<(), String> {
    if name.trim().is_empty() || name == "." || name == ".." {
        return Err(tr("Tên không được để trống.", "The name cannot be empty.").into());
    }
    if name.contains('/') || name.contains('\0') {
        return Err(tr("Tên không được chứa dấu /", "The name cannot contain /").into());
    }
    if name.len() > 255 {
        return Err(tr("Tên quá dài.", "The name is too long.").into());
    }
    Ok(())
}

fn split_name(name: &str, is_dir: bool) -> (String, String) {
    if !is_dir {
        if let Some(i) = name.rfind('.') {
            if i > 0 {
                return (name[..i].into(), name[i..].into());
            }
        }
    }
    (name.into(), String::new())
}

/// Tên chưa dùng: "Thư mục mới", "Thư mục mới (2)"...
pub fn free_path(dir: &Path, name: &str, is_dir: bool) -> PathBuf {
    let (stem, ext) = split_name(name, is_dir);
    let mut p = dir.join(name);
    let mut n = 2;
    while exists(&p) {
        p = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    p
}

fn copy_name(dir: &Path, name: &str, is_dir: bool) -> PathBuf {
    let (stem, ext) = split_name(name, is_dir);
    free_path(dir, &format!("{stem} - Copy{ext}"), is_dir)
}

fn same_file(a: &Path, b: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    match (fs::symlink_metadata(a), fs::symlink_metadata(b)) {
        (Ok(x), Ok(y)) => x.dev() == y.dev() && x.ino() == y.ino(),
        _ => false,
    }
}

pub fn rename(path: &Path, new: &str) -> Result<PathBuf, String> {
    valid_name(new)?;
    let to = path.parent().ok_or(tr("Không đổi tên được mục này.", "This item cannot be renamed."))?.join(new);
    if to == path {
        return Ok(to);
    }
    // APFS không phân biệt hoa thường: "a" -> "A" vẫn là cùng một file, phải cho phép.
    let case_only = path.file_name().is_some_and(|o| fold(&o.to_string_lossy(), true) == fold(new, true));
    if exists(&to) && !(case_only && same_file(path, &to)) {
        return Err(tr("Đã có một mục trùng tên ở đây.", "An item with this name already exists here.").into());
    }
    fs::rename(path, &to).map_err(|e| msg(&e))?;
    Ok(to)
}

/// Đổi tên nhiều mục một lượt: tất cả thành công, hoặc trả lại như cũ.
/// Đi qua tên tạm để đổi vòng (a -> b, b -> a) hay đánh số lại vẫn đúng.
pub fn rename_many(items: &[(PathBuf, String)]) -> Result<Vec<PathBuf>, String> {
    let mut plan = Vec::new();
    let mut targets = HashSet::new();
    for (from, name) in items {
        valid_name(name)?;
        let dir = from.parent().ok_or(tr("Không đổi tên được mục này.", "This item cannot be renamed."))?;
        if !targets.insert((dir.to_path_buf(), fold(name, true))) {
            return Err(format!("{name}: {}", tr("tên này bị trùng.", "this name is used twice.")));
        }
        plan.push((from.clone(), dir.join(name)));
    }
    let mut tmps: Vec<(usize, PathBuf)> = Vec::new(); // đã chuyển sang tên tạm
    let mut fail = None;
    for (i, (from, to)) in plan.iter().enumerate() {
        if from == to {
            continue;
        }
        let tmp = free_path(from.parent().unwrap(), &format!(".explora-ren-{}-{i}", std::process::id()), true);
        match fs::rename(from, &tmp) {
            Ok(()) => tmps.push((i, tmp)),
            Err(e) => {
                fail = Some((i, msg(&e)));
                break;
            }
        }
    }
    let mut done = 0;
    if fail.is_none() {
        for (i, tmp) in &tmps {
            let to = &plan[*i].1;
            // Mọi mục nguồn đã rời chỗ, nên còn thấy tên đích tức là file của người khác.
            let r = if exists(to) { Err(io::ErrorKind::AlreadyExists.into()) } else { fs::rename(tmp, to) };
            if let Err(e) = r {
                fail = Some((*i, msg(&e)));
                break;
            }
            done += 1;
        }
    }
    let Some((i, why)) = fail else { return Ok(plan.into_iter().map(|p| p.1).collect()) };
    let mut stuck = String::new();
    for (i, tmp) in &tmps[..done] {
        let _ = fs::rename(&plan[*i].1, tmp);
    }
    for (i, tmp) in &tmps {
        if exists(&plan[*i].0) || fs::rename(tmp, &plan[*i].0).is_err() {
            stuck += &format!(" {} {}", tr("Dữ liệu còn ở", "The data is still at"), tmp.display());
        }
    }
    let name = plan[i].1.file_name().unwrap_or_default().to_string_lossy().into_owned();
    Err(format!("{name}: {why} {}{stuck}", tr("Chưa mục nào được đổi tên.", "Nothing was renamed.")))
}

pub fn trash_one(p: &Path) -> Result<(), String> {
    #[allow(unused_mut)]
    let mut ctx = trash::TrashContext::default();
    #[cfg(target_os = "macos")]
    {
        // Gọi thẳng NSFileManager, không cần xin quyền điều khiển Finder.
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        ctx.set_delete_method(DeleteMethod::NsFileManager);
    }
    ctx.delete(p).map_err(|e| format!("{}: {e}", tr("Không đưa vào Thùng rác được", "Could not move to Trash")))
}

#[derive(Default)]
pub struct Progress {
    pub cancel: AtomicBool,
    pub total: AtomicU64,
    pub done: AtomicU64,
    pub current: Mutex<Option<PathBuf>>, // file đích đang ghi, để đo dung lượng đã chép
}

impl Progress {
    fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }
}

const CANCEL: &str = "cancelled";

pub fn tree_size(p: &Path, cancel: &AtomicBool) -> (u64, u64) {
    let (mut bytes, mut count) = (0, 0);
    let mut stack = vec![p.to_path_buf()];
    while let Some(p) = stack.pop() {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        let Ok(m) = fs::symlink_metadata(&p) else { continue };
        count += 1;
        if m.is_dir() {
            if let Ok(rd) = fs::read_dir(&p) {
                stack.extend(rd.flatten().map(|d| d.path()));
            }
        } else {
            bytes += m.len();
        }
    }
    (bytes, count)
}

fn copy_tree(src: &Path, dst: &Path, pr: &Progress) -> Result<(), String> {
    if pr.cancelled() {
        return Err(CANCEL.into());
    }
    let at = |e: io::Error| format!("{}: {}", src.file_name().unwrap_or_default().to_string_lossy(), msg(&e));
    let m = fs::symlink_metadata(src).map_err(at)?;
    let t = m.file_type();
    if t.is_symlink() {
        let link = fs::read_link(src).map_err(at)?;
        std::os::unix::fs::symlink(link, dst).map_err(at)?;
    } else if t.is_dir() {
        fs::create_dir(dst).map_err(at)?;
        for d in fs::read_dir(src).map_err(at)? {
            let d = d.map_err(at)?;
            copy_tree(&d.path(), &dst.join(d.file_name()), pr)?;
        }
        fs::set_permissions(dst, m.permissions()).map_err(at)?;
    } else if t.is_file() {
        *pr.current.lock().unwrap() = Some(dst.to_path_buf());
        // Trên APFS, std::fs::copy dùng clonefile nên gần như tức thời.
        let r = fs::copy(src, dst);
        *pr.current.lock().unwrap() = None;
        r.map_err(at)?;
    } else {
        return Err(format!("{}: {}", src.display(), tr("loại file đặc biệt, không sao chép được.", "special file, cannot be copied.")));
    }
    if !t.is_dir() {
        pr.done.fetch_add(m.len(), Ordering::Relaxed);
    }
    Ok(())
}

fn remove_any(p: &Path) -> io::Result<()> {
    if fs::symlink_metadata(p)?.is_dir() {
        fs::remove_dir_all(p)
    } else {
        fs::remove_file(p)
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Policy {
    Replace,
    Skip,
    Keep,
}

#[derive(Serialize, Default, Debug)]
pub struct Outcome {
    pub created: Vec<String>,
    pub errors: Vec<String>,
    pub cancelled: bool,
}

fn canon(p: &Path) -> PathBuf {
    fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())
}

fn in_dir(src: &Path, dest: &Path) -> bool {
    src.parent().is_some_and(|p| canon(p) == canon(dest))
}

pub fn conflicts(srcs: &[PathBuf], dest: &Path) -> Vec<String> {
    srcs.iter()
        .filter(|s| !in_dir(s, dest))
        .filter_map(|s| s.file_name())
        .filter(|n| exists(&dest.join(n)))
        .map(|n| n.to_string_lossy().into_owned())
        .collect()
}

pub fn transfer(srcs: &[PathBuf], dest: &Path, mv: bool, policy: Policy, pr: &Progress) -> Outcome {
    let mut out = Outcome::default();
    for s in srcs {
        if pr.cancelled() {
            out.cancelled = true;
            break;
        }
        match transfer_one(s, dest, mv, policy, pr) {
            Ok(Some(p)) => out.created.push(p.to_string_lossy().into_owned()),
            Ok(None) => {}
            Err(e) if e == CANCEL => {
                out.cancelled = true;
                break;
            }
            Err(e) => out.errors.push(e),
        }
    }
    out
}

fn transfer_one(src: &Path, dest: &Path, mv: bool, policy: Policy, pr: &Progress) -> Result<Option<PathBuf>, String> {
    let name = src.file_name().ok_or(tr("Không thể sao chép ổ đĩa gốc.", "The root disk cannot be copied."))?.to_string_lossy().into_owned();
    let sm = fs::symlink_metadata(src).map_err(|e| format!("{name}: {}", msg(&e)))?;
    let is_dir = sm.is_dir();
    if is_dir && canon(dest).starts_with(canon(src)) {
        return Err(format!("{name}: {}", tr("không thể đặt một thư mục vào bên trong chính nó.", "a folder cannot be placed inside itself.")));
    }
    let same = in_dir(src, dest);
    if same && mv {
        return Ok(None);
    }
    let mut target = dest.join(&name);
    let mut replace = false;
    if same {
        target = copy_name(dest, &name, is_dir);
    } else if exists(&target) {
        match policy {
            Policy::Skip => return Ok(None),
            Policy::Keep => target = free_path(dest, &name, is_dir),
            Policy::Replace => replace = true,
        }
    }

    // Luôn làm trên tên tạm rồi mới đổi về tên thật: hỏng giữa chừng thì đích không có file dở dang.
    let tmp = free_path(dest, &format!(".explora-{}.tmp", std::process::id()), true);
    let mut moved = false;
    if mv {
        match fs::rename(src, &tmp) {
            Ok(()) => moved = true,
            Err(e) if e.kind() == io::ErrorKind::CrossesDevices => {}
            Err(e) => return Err(format!("{name}: {}", msg(&e))),
        }
    }
    if !moved {
        if let Err(e) = copy_tree(src, &tmp, pr) {
            if exists(&tmp) {
                let _ = remove_any(&tmp);
            }
            return Err(e);
        }
    }
    let undo = |why: String| {
        let back = if moved { fs::rename(&tmp, src) } else { remove_any(&tmp) };
        match back {
            Ok(()) => format!("{name}: {why}"),
            Err(_) => format!("{name}: {why} {} {}", tr("Dữ liệu còn ở", "The data is still at"), tmp.display()),
        }
    };
    // Bản cũ vào Thùng rác chứ không bị ghi đè, để còn lấy lại được.
    if replace {
        if let Err(e) = trash_one(&target) {
            return Err(undo(e));
        }
    } else if exists(&target) {
        return Err(undo(tr("vừa có mục trùng tên xuất hiện.", "an item with the same name just appeared.").into()));
    }
    if let Err(e) = fs::rename(&tmp, &target) {
        return Err(undo(msg(&e)));
    }
    if mv && !moved {
        remove_any(src).map_err(|e| format!("{name}: {} ({})", tr("đã chép xong nhưng chưa xóa được bản gốc", "copied, but the original could not be removed"), msg(&e)))?;
    }
    Ok(Some(target))
}

/// Chữ thường; nếu `keep` là false thì bỏ dấu tiếng Việt.
/// Tên file trên Mac có thể ở dạng NFD nên phải chuẩn hóa trước khi so.
pub fn fold(s: &str, keep: bool) -> String {
    let low = s.to_lowercase();
    if keep {
        return low.nfc().collect();
    }
    low.nfd().filter(|c| !is_combining_mark(*c)).map(|c| if c == 'đ' { 'd' } else { c }).collect()
}

/// Gõ không dấu thì tìm bỏ qua dấu; gõ có dấu thì tìm đúng dấu.
pub fn matcher(q: &str) -> impl Fn(&str) -> bool {
    let keep = fold(q, true) != fold(q, false);
    let words: Vec<String> = fold(q, keep).split_whitespace().map(String::from).collect();
    move |name| {
        let n = fold(name, keep);
        words.iter().all(|w| n.contains(w.as_str()))
    }
}

pub const SEARCH_LIMIT: usize = 5000;

pub fn search(root: &Path, q: &str, hidden: bool, stop: impl Fn() -> bool, mut emit: impl FnMut(Vec<Entry>)) -> bool {
    let hit = matcher(q);
    let mut queue = VecDeque::from([root.to_path_buf()]);
    let (mut batch, mut found, mut last) = (Vec::new(), 0, Instant::now());
    while let Some(dir) = queue.pop_front() {
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for d in rd.flatten() {
            if stop() {
                return false;
            }
            let Ok(e) = entry(&d.path()) else { continue };
            if e.hidden && !hidden {
                continue;
            }
            // /System/Volumes là bản lặp của cả ổ đĩa; gói .app không cần lục bên trong.
            if e.is_dir && !e.is_symlink && !e.is_package && e.path != "/System/Volumes" && e.path != "/dev" {
                queue.push_back(d.path());
            }
            if hit(&e.name) {
                batch.push(e);
                found += 1;
            }
            if batch.len() >= 200 || (!batch.is_empty() && last.elapsed() > Duration::from_millis(150)) {
                emit(std::mem::take(&mut batch));
                last = Instant::now();
            }
            if found >= SEARCH_LIMIT {
                emit(batch);
                return true;
            }
        }
    }
    emit(batch);
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(tag: &str) -> PathBuf {
        let home = std::env::var("HOME").unwrap();
        let p = Path::new(&home).join(format!(".explora-test-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(p.join("a/sub")).unwrap();
        fs::create_dir_all(p.join("b")).unwrap();
        fs::write(p.join("a/f.txt"), "moi").unwrap();
        fs::write(p.join("a/sub/g.txt"), "12345").unwrap();
        std::os::unix::fs::symlink("f.txt", p.join("a/link")).unwrap();
        p
    }
    fn read(p: PathBuf) -> String {
        fs::read_to_string(p).unwrap()
    }
    fn clean(dir: &Path) {
        // Không được sót file tạm.
        assert!(!list(dir, true).unwrap().iter().any(|e| e.name.starts_with(".explora-")));
    }

    #[test]
    fn copy_folder_keeps_source_and_links() {
        let t = tmp("copy");
        let pr = Progress::default();
        let o = transfer(&[t.join("a")], &t.join("b"), false, Policy::Skip, &pr);
        assert!(o.errors.is_empty(), "{o:?}");
        assert_eq!(read(t.join("b/a/sub/g.txt")), "12345");
        assert!(fs::symlink_metadata(t.join("b/a/link")).unwrap().file_type().is_symlink());
        assert!(t.join("a/f.txt").exists());
        assert_eq!(pr.done.load(Ordering::Relaxed), tree_size(&t.join("a"), &AtomicBool::new(false)).0);
        clean(&t.join("b"));
        fs::remove_dir_all(t).unwrap();
    }

    #[test]
    fn copy_in_place_makes_numbered_copies() {
        let t = tmp("dup");
        for want in ["f - Copy.txt", "f - Copy (2).txt"] {
            let o = transfer(&[t.join("a/f.txt")], &t.join("a"), false, Policy::Replace, &Progress::default());
            assert_eq!(o.created, [t.join("a").join(want).to_string_lossy()]);
        }
        fs::remove_dir_all(t).unwrap();
    }

    #[test]
    fn move_policies() {
        let t = tmp("move");
        let (src, b) = (t.join("a/f.txt"), t.join("b"));
        fs::write(b.join("f.txt"), "cu").unwrap();
        assert_eq!(conflicts(&[src.clone()], &b), ["f.txt"]);
        transfer(&[src.clone()], &b, true, Policy::Skip, &Progress::default());
        assert_eq!((read(b.join("f.txt")).as_str(), src.exists()), ("cu", true));
        transfer(&[src.clone()], &b, true, Policy::Keep, &Progress::default());
        assert_eq!((read(b.join("f.txt")).as_str(), read(b.join("f (2).txt")).as_str(), src.exists()), ("cu", "moi", false));
        fs::write(&src, "thay").unwrap();
        let o = transfer(&[src.clone()], &b, true, Policy::Replace, &Progress::default());
        assert!(o.errors.is_empty(), "{o:?}");
        assert_eq!((read(b.join("f.txt")).as_str(), src.exists()), ("thay", false));
        clean(&b);
        fs::remove_dir_all(t).unwrap();
    }

    #[test]
    fn refuses_folder_into_itself() {
        let t = tmp("self");
        for mv in [true, false] {
            let o = transfer(&[t.join("a")], &t.join("a/sub"), mv, Policy::Keep, &Progress::default());
            assert_eq!(o.errors.len(), 1);
        }
        assert_eq!(read(t.join("a/f.txt")), "moi");
        fs::remove_dir_all(t).unwrap();
    }

    #[test]
    fn move_across_devices() {
        let shm = PathBuf::from(format!("/dev/shm/explora-{}", std::process::id()));
        if fs::create_dir_all(&shm).is_err() {
            return;
        }
        let t = tmp("dev");
        let o = transfer(&[t.join("a")], &shm, true, Policy::Skip, &Progress::default());
        assert!(o.errors.is_empty(), "{o:?}");
        assert_eq!(read(shm.join("a/sub/g.txt")), "12345");
        assert!(!t.join("a").exists());
        fs::remove_dir_all(t).unwrap();
        fs::remove_dir_all(shm).unwrap();
    }

    #[test]
    fn cancel_leaves_nothing_behind() {
        let t = tmp("cancel");
        let pr = Progress::default();
        pr.cancel.store(true, Ordering::Relaxed);
        assert!(copy_tree(&t.join("a"), &t.join("b/a"), &pr).is_err());
        assert!(transfer(&[t.join("a")], &t.join("b"), false, Policy::Skip, &pr).cancelled);
        assert!(list(&t.join("b"), true).unwrap().is_empty());
        fs::remove_dir_all(t).unwrap();
    }

    #[test]
    fn rename_never_overwrites() {
        let t = tmp("ren");
        fs::write(t.join("a/h.txt"), "h").unwrap();
        assert!(rename(&t.join("a/f.txt"), "h.txt").is_err());
        assert!(rename(&t.join("a/f.txt"), "x/y").is_err());
        assert_eq!(read(t.join("a/h.txt")), "h");
        rename(&t.join("a/f.txt"), "F.txt").unwrap();
        assert_eq!(read(t.join("a/F.txt")), "moi");
        fs::remove_dir_all(t).unwrap();
    }

    #[test]
    fn batch_rename_swaps_or_rolls_back() {
        let t = tmp("many");
        let d = t.join("b");
        for n in ["1", "2", "3", "khac"] {
            fs::write(d.join(n), n).unwrap();
        }
        let it = |v: &[(&str, &str)]| v.iter().map(|(a, b)| (d.join(a), b.to_string())).collect::<Vec<_>>();
        rename_many(&it(&[("1", "2"), ("2", "3"), ("3", "1")])).unwrap();
        assert_eq!([read(d.join("1")), read(d.join("2")), read(d.join("3"))], ["3", "1", "2"]);
        // Trùng với file ngoài danh sách, trùng nhau, và nguồn không tồn tại: không được đổi gì.
        assert!(rename_many(&it(&[("1", "x"), ("2", "khac")])).is_err());
        assert!(rename_many(&it(&[("1", "x"), ("2", "X")])).is_err());
        assert!(rename_many(&it(&[("1", "x"), ("mat", "y")])).is_err());
        let mut left: Vec<_> = list(&d, true).unwrap().into_iter().map(|e| e.name).collect();
        left.sort();
        assert_eq!(left, ["1", "2", "3", "khac"]);
        assert_eq!([read(d.join("1")), read(d.join("khac"))], ["3", "khac"]);
        fs::remove_dir_all(t).unwrap();
    }

    #[test]
    fn vietnamese_search() {
        let nfd: String = "Đường Hồ Chí Minh.skp".nfd().collect();
        assert!(matcher("duong ho")(&nfd));
        assert!(matcher("đường")(&nfd));
        assert!(!matcher("dượng")(&nfd));
        let t = tmp("find");
        let mut hits = vec![];
        search(&t, "g.txt", false, || false, |b| hits.extend(b));
        assert_eq!(hits.len(), 1);
        fs::remove_dir_all(t).unwrap();
    }
}
