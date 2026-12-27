'use strict';
const { invoke, convertFileSrc } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const $ = id => document.getElementById(id);
const PC = 'pc:'; // trang "Máy Mac này", nằm trên cả thư mục gốc
const box = $('content'), canvas = $('canvas');

/* ---------- Trạng thái ---------- */
let saved = {};
try { saved = JSON.parse(localStorage.getItem('explora') || '{}'); } catch { /* bỏ qua cấu hình hỏng */ }
const cfg = Object.assign({ view: 'details', hidden: false, sort: 'name', asc: true, favs: [], favOpen: true, tabs: [], side: 220 }, saved, { lang: LANG });
if (cfg.pins) { cfg.favs.push(...cfg.pins.map(path => ({ path, dir: true }))); delete cfg.pins; } // chuyển từ bản đầu
const save = () => {
  cfg.tabs = tabs.map(t => t.path);
  try { localStorage.setItem('explora', JSON.stringify(cfg)); } catch { /* không lưu được thì thôi */ }
};
let tabs = [], T = null, places = [], vols = [];
let view = [];            // các mục đang hiển thị, đã lọc và sắp xếp
let clip = null;          // { paths, cut }
let renaming = null, dragging = null, busySearch = 0, seq = 1;
const open = new Set();   // các nhánh cây thư mục đang mở
const kids = new Map();

const base = p => p === PC ? _('Máy Mac này') : p === '/' ? (vols[0]?.name || '/') : p.slice(p.lastIndexOf('/') + 1);
const parent = p => p === PC ? null : p === '/' ? PC : p.slice(0, p.lastIndexOf('/')) || '/';
const label = p => places.find(x => x.path === p)?.name || base(p);
const coll = new Intl.Collator(LOC, { numeric: true, sensitivity: 'base' });
const fmtDate = new Intl.DateTimeFormat(LOC, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const date = ms => ms ? fmtDate.format(ms).replace(',', '') : '';
// Đơn vị 1000 byte, trùng với số liệu Finder hiển thị.
function size(b) {
  if (b < 1000) return b + ' B';
  const u = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let i = -1;
  do { b /= 1000; i++; } while (b >= 999.5 && i < 4);
  return b.toLocaleString(LOC, { maximumFractionDigits: b < 10 ? 1 : 0 }) + ' ' + u[i];
}

let toastT;
function toast(m) {
  $('toast').textContent = String(m).replace(/^\[quyen\] /, '');
  $('toast').classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => $('toast').classList.remove('on'), 4500);
}
const attempt = async (name, args) => {
  try { return await invoke(name, args); } catch (e) { toast(e); return undefined; }
};

/* ---------- Điều hướng ---------- */
const newTab = path => ({ path, hist: [path], hi: 0, items: [], sel: new Set(), focus: null, anchor: null, query: '', error: null, stamp: null, top: 0 });

async function load(t, { pick, keep } = {}) {
  const ticket = t.ticket = seq++;
  if (t.query) return runSearch(t);
  let items = [], error = null, stamp = null;
  try {
    if (t.path === PC) vols = await invoke('volumes');
    else {
      stamp = await invoke('dir_stamp', { path: t.path });
      items = await invoke('list_dir', { path: t.path, hidden: cfg.hidden });
    }
  } catch (e) { error = String(e); }
  if (t.ticket !== ticket) return; // đã chuyển đi nơi khác trong lúc chờ
  Object.assign(t, { items, error, stamp });
  const have = new Set(items.map(i => i.path));
  t.sel = new Set((pick || (keep ? [...t.sel] : [])).filter(p => have.has(p)));
  t.focus = pick?.find(p => have.has(p)) || (keep && have.has(t.focus) ? t.focus : null);
  t.anchor = t.focus;
  if (t !== T) return;
  if (!keep) box.scrollTop = t.top;
  render();
  if (pick) reveal(t.focus);
}
function go(path, { push = true, pick } = {}) {
  const t = T;
  stopSearch();
  if (push && path !== t.path) {
    t.hist = t.hist.slice(0, t.hi + 1);
    t.hist.push(path);
    t.hi++;
  }
  t.path = path; t.query = ''; $('q').value = ''; t.top = 0; t.items = []; t.error = null;
  chrome(); save();
  return load(t, { pick });
}
function step(d) {
  const n = T.hi + d;
  if (n < 0 || n >= T.hist.length) return;
  const from = T.path;
  T.hi = n;
  // Quay lại thư mục cha thì chọn sẵn thư mục vừa rời đi.
  go(T.hist[n], { push: false, pick: parent(from) === T.hist[n] ? [from] : undefined });
}
function up() {
  const p = parent(T.path);
  if (p) go(p, { pick: [T.path] });
}
const refresh = (o = { keep: true }) => { kids.clear(); side(); return load(T, o); };

function addTab(path, show = true) {
  const t = newTab(path);
  tabs.splice(T ? tabs.indexOf(T) + 1 : 0, 0, t);
  if (show || !T) showTab(t); else { load(t); chrome(); }
  save();
}
function showTab(t) {
  if (T) T.top = box.scrollTop;
  stopSearch();
  T = t; renaming = null;
  $('q').value = t.query;
  chrome(); render(); box.scrollTop = t.top;
  load(t, { keep: true });
}
function closeTab(t) {
  if (tabs.length === 1) return go(places[0].path);
  const i = tabs.indexOf(t);
  tabs.splice(i, 1);
  if (t === T) { T = null; showTab(tabs[Math.min(i, tabs.length - 1)]); } else chrome();
  save();
}

/* ---------- Tìm kiếm ---------- */
function stopSearch() { if (busySearch) { busySearch = 0; invoke('cancel_search'); } }
async function runSearch(t) {
  const id = busySearch = seq++;
  Object.assign(t, { items: [], error: null, sel: new Set(), focus: null, anchor: null });
  render();
  const more = await invoke('search', { id, root: t.path === PC ? '/' : t.path, query: t.query, hidden: cfg.hidden });
  if (busySearch !== id) return;
  busySearch = 0;
  render();
  if (more) toast(_('Chỉ hiện 5.000 kết quả đầu tiên. Hãy gõ cụ thể hơn.'));
}
listen('found', ({ payload: p }) => {
  if (p.id !== busySearch) return;
  T.items.push(...p.items);
  render();
});
let qT;
$('q').addEventListener('input', () => {
  clearTimeout(qT);
  qT = setTimeout(() => {
    const q = $('q').value.trim();
    if (q === T.query) return;
    stopSearch(); T.query = q; box.scrollTop = 0; load(T);
  }, 250);
});
const clearSearch = () => { clearTimeout(qT); $('q').value = ''; if (T.query) { stopSearch(); T.query = ''; load(T); } render(); box.focus(); };

/* ---------- Khung giao diện ---------- */
function chrome() {
  $('tabs').innerHTML = tabs.map((t, i) => `<div class="tab${t === T ? ' on' : ''}" data-tab="${i}" title="${esc(t.path === PC ? base(PC) : t.path)}">${t.path === PC ? ic('pc') : FOLDER}<span class="t">${esc(label(t.path))}</span><button data-x="${i}" title="${_('Đóng tab (⌘W)')}">${ic('x')}</button></div>`).join('');
  document.title = label(T.path);
  const chain = [];
  for (let p = T.path; p; p = parent(p)) chain.unshift(p);
  $('path').hidden = true; $('crumbs').hidden = false;
  // Không đủ chỗ thì gom dần các cấp giữa vào nút "…".
  for (let n = 0; n === 0 || n <= chain.length - 3; n++) {
    const shown = n ? [...chain.slice(0, 2), null, ...chain.slice(2 + n)] : chain;
    $('crumbs').innerHTML = shown.map(p => p === null
      ? `<button data-more title="${_('Các thư mục bị ẩn')}">…</button>`
      : `<button data-go="${esc(p)}" data-drop="${esc(p)}">${p === PC ? ic('pc') : `<span>${esc(base(p))}</span>`}</button>`).join(ic('chev'));
    $('crumbs').more = chain.slice(2, 2 + n);
    if ($('crumbs').scrollWidth <= $('crumbs').clientWidth) break;
  }
  $('q').placeholder = _('Tìm trong {0}', label(T.path));
  star(); tools(); sideMark();
}
function tools() {
  const b = (n, off) => document.querySelectorAll(`[data-cmd="${n}"]`).forEach(x => { x.disabled = off; });
  const n = T.sel.size, pc = T.path === PC && !T.query;
  b('back', T.hi === 0); b('forward', T.hi >= T.hist.length - 1); b('up', T.path === PC);
  b('cut', !n); b('copy', !n); b('trash', !n); b('rename', n !== 1); b('paste', !clip || pc || !!T.query);
  document.querySelector('[data-menu="new"]').disabled = pc || !!T.query;
  b('v-details', false);
  document.querySelector('[data-cmd="v-details"]').classList.toggle('on', cfg.view === 'details');
  document.querySelector('[data-cmd="v-large"]').classList.toggle('on', cfg.view === 'large');
  $('qx').hidden = !$('q').value;
  $('count').textContent = pc ? _('{0} ổ đĩa', vols.length) : busySearch ? _('Đang tìm… {0} kết quả', view.length) : T.query ? _('{0} kết quả', view.length) : _('{0} mục', view.length);
  const sel = view.filter(e => T.sel.has(e.path)), files = sel.filter(e => !e.is_dir);
  $('selinfo').textContent = n ? _('Đã chọn {0} mục', n) + (files.length === n ? ` · ${size(files.reduce((a, e) => a + e.size, 0))}` : '') : '';
}

/* ---------- Danh sách (chỉ vẽ phần nhìn thấy) ---------- */
const COLS = [['name', _('Tên'), ''], ['modified', _('Ngày sửa đổi'), ''], ['kind', _('Loại'), 'k'], ['size', _('Kích thước'), 'n']];
function sortView() {
  const s = cfg.sort, d = cfg.asc ? 1 : -1, byName = (a, b) => coll.compare(a.name, b.name) || (a.name < b.name ? -1 : 1);
  const isDir = e => e.is_dir && !e.is_package;
  if (s === 'kind') T.items.forEach(e => { e.kind = kindName(e); });
  view = [...T.items].sort((a, b) => {
    if (isDir(a) !== isDir(b)) return isDir(a) ? -1 : 1;
    if (s === 'name') return d * byName(a, b);
    const r = s === 'kind' ? coll.compare(a.kind, b.kind) : (a[s] || 0) - (b[s] || 0);
    return d * r || byName(a, b);
  });
}
function geo() {
  if (cfg.view === 'details') return { cols: 1, w: 0, h: 32, x: 0 };
  return { cols: Math.max(1, Math.floor((box.clientWidth - 20) / 116)), w: 116, h: 130, x: 10 };
}
const PREVIEW = /\.(jpe?g|png|gif|webp|heic|bmp|tiff?|svg|avif)$/i;
function itemHtml(e, i, g) {
  const cls = `it ${g.w ? 'cell' : 'row'}${T.sel.has(e.path) ? ' s' : ''}${T.focus === e.path ? ' f' : ''}${clip?.cut && clip.paths.includes(e.path) ? ' c' : ''}${e.hidden ? ' h' : ''}`;
  const pos = g.w ? `left:${g.x + (i % g.cols) * g.w}px;top:${Math.floor(i / g.cols) * g.h + 4}px` : `top:${i * g.h}px`;
  const name = renaming === e.path ? `<input id="ren" value="${esc(e.name)}" spellcheck="false">` : `<span class="t">${esc(e.name)}</span>`;
  const drop = e.is_dir && !e.is_package ? ` data-drop="${esc(e.path)}"` : '';
  const head = `<div class="${cls}" style="${pos}" data-i="${i}" draggable="${renaming !== e.path}"${drop} title="${esc(T.query ? e.path : e.name)}">`;
  if (g.w) {
    const img = !e.is_dir && PREVIEW.test(e.name) && e.size < 2e7;
    return `${head}<div class="ph">${img ? `<img src="${esc(convertFileSrc(e.path))}" data-ext loading="lazy" alt="">` : fileIcon(e)}</div>${name}</div>`;
  }
  const where = T.query ? `<small>${esc(parent(e.path))}</small>` : '';
  return `${head}<div class="nm">${fileIcon(e)}${name}${where}</div><div>${date(e.modified)}</div><div class="k">${esc(kindName(e))}</div><div class="n">${e.is_dir ? '' : size(e.size)}</div></div>`;
}
function paint() {
  if (T.path === PC && !T.query) return;
  if (!view.length) return;
  const g = geo(), rows = Math.ceil(view.length / g.cols);
  canvas.style.height = rows * g.h + 40 + 'px'; // chừa chỗ trống để bấm chuột phải vào nền
  const a = Math.max(0, Math.floor(box.scrollTop / g.h) - 6), b = Math.ceil((box.scrollTop + box.clientHeight) / g.h) + 6;
  let h = '';
  for (let i = a * g.cols; i < Math.min(view.length, b * g.cols); i++) h += itemHtml(view[i], i, g);
  canvas.innerHTML = h;
}
function render() {
  const pc = T.path === PC && !T.query;
  sortView();
  $('head').hidden = pc || cfg.view !== 'details';
  $('head').innerHTML = COLS.map(([k, n, c]) => `<button data-sort="${k}" class="${c}">${n}${cfg.sort === k ? ic(cfg.asc ? 'up' : 'down') : ''}</button>`).join('');
  canvas.style.height = '';
  if (T.error) {
    const perm = T.error.startsWith('[quyen]');
    canvas.innerHTML = `<div class="empty">${ic(perm ? 'lock' : 'info')}<p>${esc(T.error.replace(/^\[quyen\] /, ''))}</p>${perm ? `<p>${_('Bật Explora trong mục Full Disk Access (Toàn quyền truy cập ổ đĩa), rồi thoát và mở lại app.')}</p><button class="btn p" data-privacy>${_('Mở cài đặt quyền')}</button>` : `<button class="btn" data-cmd="up">${_('Lên thư mục cha')}</button>`}</div>`;
  } else if (pc) {
    canvas.innerHTML = '<div class="vols">' + vols.map(v => {
      const used = v.total ? 1 - v.free / v.total : 0;
      return `<div class="vol" data-vol="${esc(v.path)}" data-drop="${esc(v.path)}">${ic('disk')}<div><div>${esc(v.name)}</div>${v.total ? `<div class="meter"><b class="${used > .9 ? 'hot' : ''}" style="width:${(used * 100).toFixed(1)}%"></b></div><small>${_('Còn trống {0} / {1}', size(v.free), size(v.total))}</small>` : ''}</div>${v.ejectable ? `<button class="btn" data-eject="${esc(v.path)}" title="${_('Tháo ổ đĩa')}">${ic('eject')}</button>` : ''}</div>`;
    }).join('') + '</div>';
  } else if (!view.length) {
    canvas.innerHTML = `<div class="empty"><p>${busySearch ? _('Đang tìm…') : T.query ? _('Không có kết quả cho “{0}”.', esc(T.query)) : _('Thư mục này trống.')}</p></div>`;
  } else paint();
  tools();
}
// Chỉ đổi lớp CSS chứ không vẽ lại, nhờ vậy nhấp đúp và kéo thả không bị ngắt.
function mark() {
  canvas.querySelectorAll('.it').forEach(n => {
    const p = view[n.dataset.i].path;
    n.classList.toggle('s', T.sel.has(p)); n.classList.toggle('f', T.focus === p);
  });
  tools();
}
function reveal(p) {
  const i = view.findIndex(e => e.path === p);
  if (i < 0) return;
  const g = geo(), y = Math.floor(i / g.cols) * g.h;
  if (y < box.scrollTop) box.scrollTop = y;
  else if (y + g.h > box.scrollTop + box.clientHeight) box.scrollTop = y + g.h - box.clientHeight + 6;
  paint();
}
let raf = 0;
box.addEventListener('scroll', () => { if (!renaming && !raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); });
new ResizeObserver(() => { if (T && !renaming) { paint(); if ($('path').hidden) chrome(); } }).observe(box);
canvas.addEventListener('error', e => { // ảnh hỏng thì quay về biểu tượng
  if (e.target.tagName === 'IMG') { const n = e.target.closest('.it'); if (n) e.target.parentNode.innerHTML = fileIcon(view[n.dataset.i]); }
}, true);

/* ---------- Chọn ---------- */
const selected = () => view.filter(e => T.sel.has(e.path));
function select(i, { toggle, range } = {}) {
  const e = view[i];
  if (!e) return;
  if (range) {
    const a = Math.max(0, view.findIndex(x => x.path === T.anchor));
    if (!toggle) T.sel.clear();
    for (let k = Math.min(a, i); k <= Math.max(a, i); k++) T.sel.add(view[k].path);
  } else {
    if (toggle) { if (!T.sel.delete(e.path)) T.sel.add(e.path); } else T.sel = new Set([e.path]);
    T.anchor = e.path;
  }
  T.focus = e.path;
  mark();
}
box.addEventListener('mousedown', ev => {
  if (ev.target.closest('input,button,.vol')) return;
  const n = ev.target.closest('.it');
  if (n) {
    const i = +n.dataset.i, on = T.sel.has(view[i].path);
    if (ev.button === 2 || (ev.ctrlKey && !ev.metaKey)) { if (!on) select(i); return; }
    if (ev.button === 1) return;
    if (ev.shiftKey || ev.metaKey) select(i, { toggle: ev.metaKey, range: ev.shiftKey });
    else if (!on) select(i);
    else n.addEventListener('mouseup', () => { if (!dragging) select(i); }, { once: true });
    return;
  }
  if (ev.offsetX > box.clientWidth && ev.target === box) return;
  if (!ev.metaKey && !ev.shiftKey) { T.sel.clear(); mark(); }
  if (ev.button === 0 && view.length && !(ev.ctrlKey)) rubber(ev);
});
function rubber(ev) {
  const keep = new Set(T.sel), r = box.getBoundingClientRect(), g = geo();
  const at = e => [e.clientX - r.left + box.scrollLeft, e.clientY - r.top + box.scrollTop];
  const [x0, y0] = at(ev);
  let band = null;
  const mv = e => {
    if (e.clientY > r.bottom - 12) box.scrollTop += 16; else if (e.clientY < r.top + 12) box.scrollTop -= 16;
    const [x, y] = at(e), l = Math.min(x, x0), t = Math.min(y, y0), w = Math.abs(x - x0), h = Math.abs(y - y0);
    if (!band) { if (w + h < 5) return; band = document.createElement('div'); band.id = 'band'; box.append(band); }
    band.style.cssText = `left:${l}px;top:${t}px;width:${w}px;height:${h}px`;
    T.sel = new Set(keep);
    const c0 = g.w ? Math.max(0, Math.floor((l - g.x) / g.w)) : 0, c1 = g.w ? Math.min(g.cols - 1, Math.floor((l + w - g.x) / g.w)) : 0;
    for (let row = Math.floor(t / g.h); row <= Math.floor((t + h) / g.h); row++)
      for (let c = c0; c <= c1; c++) { const e2 = view[row * g.cols + c]; if (e2) T.sel.add(e2.path); }
    mark();
  };
  const end = () => { band?.remove(); removeEventListener('mousemove', mv); };
  addEventListener('mousemove', mv);
  addEventListener('mouseup', end, { once: true });
}
box.addEventListener('dblclick', ev => { const n = ev.target.closest('.it'); if (n && !ev.target.closest('input')) openItems([view[n.dataset.i]]); });
box.addEventListener('auxclick', ev => { const n = ev.target.closest('.it'); if (n && ev.button === 1 && view[n.dataset.i].is_dir) addTab(view[n.dataset.i].path, false); });

/* ---------- Thao tác file ---------- */
function openItems(es) {
  const dirs = es.filter(e => e.is_dir && !e.is_package);
  es.filter(e => !dirs.includes(e)).forEach(e => attempt('open_path', { path: e.path }));
  if (dirs.length === 1 && es.length === 1) go(dirs[0].path);
  else dirs.forEach(d => addTab(d.path, false));
}
function setClip(cut) {
  if (!T.sel.size) return;
  clip = { paths: [...T.sel], cut };
  paint(); tools();
}
async function paste(dest = T.path) {
  if (!clip || dest === PC || T.query) return;
  const { paths, cut } = clip;
  const o = await transfer(paths, dest, cut);
  if (o && cut && clip?.paths === paths) clip = null;
  tools();
}
async function transfer(paths, dest, mv) {
  let policy = 'skip';
  const dup = await attempt('conflicts', { paths, dest });
  if (dup === undefined) return;
  if (dup.length) {
    policy = await dialog(dup.length === 1 ? _('“{0}” đã có sẵn ở đây', dup[0]) : _('{0} mục đã có sẵn ở đây', dup.length),
      `<p>${_('Nếu chọn Thay thế, bản cũ sẽ được đưa vào Thùng rác.')}</p>`, [['skip', _('Bỏ qua')], ['keep', _('Giữ cả hai')], ['replace', _('Thay thế'), 1]]);
    if (!policy) return;
  }
  const id = seq++, card = document.createElement('div');
  card.className = 'job'; card.id = 'job' + id;
  card.innerHTML = `<div><span>${mv ? _('Đang di chuyển') : _('Đang sao chép')} ${_('{0} mục', paths.length)}</span><button class="btn">${_('Hủy')}</button></div><div class="meter"><b style="width:0"></b></div><small></small>`;
  card.querySelector('button').onclick = () => invoke('cancel_job', { id });
  const show = setTimeout(() => $('jobs').append(card), 400); // việc nhanh thì khỏi hiện
  const o = await attempt('transfer', { id, paths, dest, mv, policy });
  clearTimeout(show); card.remove();
  if (!o) return;
  if (mv) for (const p of paths) { const to = (dest === '/' ? '' : dest) + '/' + base(p); if (p !== to && o.created.includes(to)) followFavs(p, to); }
  if (o.errors.length) toast(o.errors.slice(0, 4).join('\n') + (o.errors.length > 4 ? '\n' + _('…và {0} lỗi khác', o.errors.length - 4) : ''));
  else if (o.cancelled) toast(_('Đã hủy. Những mục đã xong vẫn được giữ lại.'));
  await refresh(T.path === dest && !T.query && o.created.length ? { keep: true, pick: o.created } : undefined);
  return o;
}
listen('job', ({ payload: p }) => {
  const c = $('job' + p.id);
  if (!c || !p.total) return;
  c.querySelector('b').style.width = (p.done / p.total * 100).toFixed(1) + '%';
  c.querySelector('small').textContent = `${size(p.done)} / ${size(p.total)}`;
});
async function trash() {
  const es = selected();
  if (!es.length) return;
  const i = view.findIndex(e => T.sel.has(e.path));
  const o = await attempt('trash_paths', { paths: es.map(e => e.path) });
  if (!o) return;
  if (o.errors.length) toast(o.errors.slice(0, 4).join('\n'));
  else { cfg.favs = cfg.favs.filter(f => !es.some(e => f.path === e.path || f.path.startsWith(e.path + '/'))); save(); side(); }
  if (T.query) { T.items = T.items.filter(e => !T.sel.has(e.path) || o.errors.length); T.sel.clear(); render(); return; }
  await refresh();
  if (!T.sel.size && view.length) select(Math.min(i, view.length - 1));
}
async function create(folder) {
  if (T.path === PC || T.query) return;
  const p = await attempt('create', { dir: T.path, name: folder ? _('Thư mục mới') : _('Văn bản mới.txt'), folder });
  if (!p) return;
  await refresh({ pick: [p] });
  rename();
}
function rename() {
  const e = selected()[0];
  if (!e || T.sel.size !== 1) return;
  reveal(e.path);
  renaming = e.path; paint();
  const n = $('ren');
  if (!n) { renaming = null; return; }
  n.focus();
  const dot = e.is_dir && !e.is_package ? -1 : e.name.lastIndexOf('.');
  n.setSelectionRange(0, dot > 0 ? dot : e.name.length);
  let done = false;
  const end = async ok => {
    if (done) return;
    done = true; renaming = null;
    const v = n.value.trim();
    if (!ok || !v || v === e.name) { paint(); box.focus(); return; }
    const p = await attempt('rename', { path: e.path, name: v });
    if (p) followFavs(e.path, p);
    if (p && T.query) { Object.assign(e, { path: p, name: v }); T.sel = new Set([p]); T.focus = p; render(); }
    else if (p) await refresh({ pick: [p] });
    else paint();
    box.focus();
  };
  n.addEventListener('blur', () => end(true));
  n.addEventListener('keydown', k => {
    k.stopPropagation();
    if (k.isComposing || k.keyCode === 229) return; // đang gõ dở tiếng Việt
    if (k.key === 'Enter') end(true); else if (k.key === 'Escape') end(false);
  });
}
async function props(e) {
  const paths = e ? [e.path] : [...T.sel];
  const one = paths.length === 1 ? (e || selected()[0]) : null;
  dialog(one ? one.name : _('{0} mục', paths.length), `<dl>${one ? `<dt>${_('Loại')}</dt><dd>${esc(kindName(one))}</dd><dt>${_('Vị trí')}</dt><dd>${esc(parent(one.path))}</dd><dt>${_('Sửa đổi')}</dt><dd>${date(one.modified)}</dd>` : ''}<dt>${_('Kích thước')}</dt><dd id="psz">${_('Đang tính…')}</dd></dl>`, [['ok', _('Đóng'), 1]]);
  const r = await attempt('total_size', { paths });
  if (r && $('psz')) $('psz').textContent = `${size(r.bytes)} (${r.bytes.toLocaleString(LOC)} bytes)` + (!one || one.is_dir ? ' · ' + _('{0} mục', r.count.toLocaleString(LOC)) : '');
}
function dialog(title, body, btns) {
  return new Promise(res => {
    const v = document.createElement('div');
    v.className = 'veil';
    v.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h2>${esc(title)}</h2>${body}<div class="acts">${btns.map(([k, n, p]) => `<button class="btn${p ? ' p' : ''}" data-k="${k}">${n}</button>`).join('')}</div></div>`;
    const end = r => { v.remove(); box.focus(); res(r); };
    v.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) end(b.dataset.k); else if (e.target === v) end(null); });
    v.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') end(null); });
    document.body.append(v);
    v.querySelector('.p').focus();
  });
}

/* ---------- Lệnh và menu ---------- */
const setView = v => { cfg.view = v; save(); render(); reveal(T.focus); };
const setSort = k => { if (cfg.sort === k) cfg.asc = !cfg.asc; else { cfg.sort = k; cfg.asc = k === 'name' || k === 'kind'; } save(); render(); };
const toggleHidden = () => { cfg.hidden = !cfg.hidden; save(); refresh(); };
const CMD = {
  back: () => step(-1), forward: () => step(1), up, refresh: () => refresh(),
  cut: () => setClip(true), copy: () => setClip(false), paste: () => paste(), rename, trash,
  'v-details': () => setView('details'), 'v-large': () => setView('large'),
};
let menuEl = null;
const closeMenu = () => { menuEl?.remove(); menuEl = null; };
// items: [icon, tên, hàm, phím tắt] hoặc null để kẻ vạch
function menu(x, y, items) {
  closeMenu();
  const m = menuEl = document.createElement('div');
  m.className = 'menu';
  const list = items.filter(i => i !== false && i !== undefined).filter((it, i, a) => it || (i && a[i - 1] && i < a.length - 1));
  m.innerHTML = list.map((it, i) => it ? `<button data-m="${i}">${it[0] ? ic(it[0]) : '<i class="sp"></i>'}<span>${esc(it[1])}</span>${it[3] ? `<kbd>${it[3]}</kbd>` : ''}</button>` : '<hr>').join('');
  document.body.append(m);
  m.style.left = Math.max(6, Math.min(x, innerWidth - m.offsetWidth - 6)) + 'px';
  m.style.top = Math.max(6, Math.min(y, innerHeight - m.offsetHeight - 6)) + 'px';
  m.onclick = e => { const b = e.target.closest('[data-m]'); if (b) { closeMenu(); list[b.dataset.m][2](); } };
}
const sortItems = () => [...COLS.map(([k, n]) => [cfg.sort === k ? 'check' : '', n, () => { if (cfg.sort !== k) setSort(k); }]), null,
  [cfg.asc ? 'check' : '', _('Tăng dần'), () => { cfg.asc = true; save(); render(); }], [cfg.asc ? '' : 'check', _('Giảm dần'), () => { cfg.asc = false; save(); render(); }]];
const viewItems = () => [[cfg.view === 'details' ? 'check' : '', _('Chi tiết'), () => setView('details')], [cfg.view === 'large' ? 'check' : '', _('Biểu tượng lớn'), () => setView('large')], null,
  [cfg.hidden ? 'check' : '', _('Hiện file ẩn'), toggleHidden, '⇧⌘.'], null,
  ['', LANG === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt', () => { cfg.lang = LANG === 'vi' ? 'en' : 'vi'; save(); location.reload(); }]];
const newItems = () => [['folder', _('Thư mục'), () => create(true), '⇧⌘N'], ['documents', _('File văn bản'), () => create(false)]];

/* Yêu thích: [{ path, dir }], thứ tự do người dùng sắp */
const isFav = p => cfg.favs.some(f => f.path === p);
const favOf = e => ({ path: e.path, dir: e.is_dir && !e.is_package });
const favDone = () => { save(); side(); star(); };
function addFavs(list, at = cfg.favs.length) {
  const fresh = list.filter(f => f.path !== PC && !isFav(f.path));
  if (!fresh.length) return toast(_('Đã có trong Yêu thích.'));
  cfg.favs.splice(at, 0, ...fresh); cfg.favOpen = true; favDone();
  toast(fresh.length === 1 ? _('Đã thêm “{0}” vào Yêu thích.', base(fresh[0].path)) : _('Đã thêm {0} mục vào Yêu thích.', fresh.length));
}
const dropFav = p => { cfg.favs = cfg.favs.filter(f => f.path !== p); favDone(); };
const toggleFav = () => { if (T.path !== PC) isFav(T.path) ? dropFav(T.path) : addFavs([{ path: T.path, dir: true }]); };
function star() {
  const on = isFav(T.path), b = $('star');
  b.hidden = T.path === PC; b.classList.toggle('on', on);
  b.title = (on ? _('Bỏ khỏi Yêu thích') : _('Thêm thư mục này vào Yêu thích')) + ' (⌘D)';
}
// Đổi tên hoặc di chuyển trong app thì mục yêu thích đi theo, kể cả khi thư mục cha bị đổi.
function followFavs(from, to) {
  let hit = false;
  for (const f of cfg.favs) if (f.path === from || f.path.startsWith(from + '/')) { f.path = to + f.path.slice(from.length); hit = true; }
  if (hit) save();
}
const favItem = es => es.length === 1 && isFav(es[0].path)
  ? ['star', _('Bỏ khỏi Yêu thích'), () => dropFav(es[0].path), '']
  : ['star', _('Thêm vào Yêu thích'), () => addFavs(es), ''];
const copyPath = ps => attempt('copy_text', { text: ps.join('\n') }).then(r => { if (r !== undefined) toast(_('Đã chép đường dẫn.')); });

function itemMenu(x, y) {
  const es = selected(), e = es[0], one = es.length === 1, dir = one && e.is_dir;
  menu(x, y, [
    ['open', _('Mở'), () => openItems(es), '↩'],
    dir && ['plus', _('Mở trong tab mới'), () => addTab(e.path)],
    one && e.is_package && ['box', _('Xem nội dung gói'), () => go(e.path)],
    one && ['eye', _('Xem nhanh'), () => attempt('quick_look', { path: e.path }), 'Space'],
    T.query && one && ['folder', _('Mở vị trí của mục này'), () => go(parent(e.path), { pick: [e.path] })],
    null,
    ['cut', _('Cắt'), CMD.cut, '⌘X'], ['copy', _('Sao chép'), CMD.copy, '⌘C'],
    dir && !e.is_package && clip && ['paste', _('Dán vào thư mục này'), () => paste(e.path)],
    one && ['rename', _('Đổi tên'), rename, 'F2'], ['trash', _('Đưa vào Thùng rác'), trash, 'Del'],
    null,
    ['link', _('Chép đường dẫn'), () => copyPath(es.map(i => i.path)), '⇧⌘C'],
    dir && ['term', _('Mở Terminal tại đây'), () => attempt('terminal', { dir: e.path })],
    one && ['desktop', _('Hiện trong Finder'), () => attempt('reveal', { path: e.path })],
    favItem(es.map(favOf)),
    null, ['info', _('Thuộc tính'), () => props(), '⌥↩'],
  ]);
}
const bgMenu = (x, y) => menu(x, y, [
  ['folder', _('Thư mục mới'), () => create(true), '⇧⌘N'], ['documents', _('File văn bản mới'), () => create(false)], null,
  clip && ['paste', _('Dán'), CMD.paste, '⌘V'], ['refresh', _('Làm mới'), CMD.refresh, 'F5'], ['star', isFav(T.path) ? _('Bỏ thư mục này khỏi Yêu thích') : _('Thêm thư mục này vào Yêu thích'), toggleFav, '⌘D'], ['', cfg.hidden ? _('Hiện file ẩn: bật') : _('Hiện file ẩn: tắt'), toggleHidden, '⇧⌘.'], null,
  ['link', _('Chép đường dẫn thư mục này'), () => copyPath([T.path])], ['term', _('Mở Terminal tại đây'), () => attempt('terminal', { dir: T.path })],
]);
// WebKit có thể gửi thêm sự kiện click sau khi bấm chuột phải; cờ này để bỏ qua nó.
let rightClick = false;
addEventListener('contextmenu', ev => {
  rightClick = true;
  if (ev.target.closest('input')) return;
  ev.preventDefault();
  const ff = ev.target.closest('[data-file]')?.dataset.file;
  if (ff) return menu(ev.clientX, ev.clientY, [['open', _('Mở'), () => attempt('open_path', { path: ff })], ['folder', _('Mở vị trí của mục này'), () => go(parent(ff), { pick: [ff] })], null, favItem([{ path: ff, dir: false }]), ['link', _('Chép đường dẫn'), () => copyPath([ff])]]);
  const s = ev.target.closest('.sd[data-go]');
  if (s && s.dataset.go !== PC) {
    const p = s.dataset.go;
    return menu(ev.clientX, ev.clientY, [['plus', _('Mở trong tab mới'), () => addTab(p)], favItem([{ path: p, dir: true }]), ['term', _('Mở Terminal tại đây'), () => attempt('terminal', { dir: p })], ['link', _('Chép đường dẫn'), () => copyPath([p])]]);
  }
  if (!ev.target.closest('#content') || (T.path === PC && !T.query)) return;
  if (ev.target.closest('.it')) itemMenu(ev.clientX, ev.clientY);
  else if (!T.query && !T.error) bgMenu(ev.clientX, ev.clientY);
});
addEventListener('mousedown', e => {
  rightClick = false;
  if (menuEl && !e.target.closest('.menu')) closeMenu();
  // Bấm nút bằng chuột không được giữ tiêu điểm, để phím Enter/mũi tên luôn thuộc về danh sách.
  if (e.target.closest('button') && !e.target.closest('.dlg')) { e.preventDefault(); box.focus(); }
  if (e.button === 3) { e.preventDefault(); step(-1); } else if (e.button === 4) { e.preventDefault(); step(1); }
}, true);
addEventListener('blur', closeMenu);
addEventListener('click', ev => {
  if (rightClick || ev.button) return;
  const q = s => ev.target.closest(s);
  let n;
  if ((n = q('[data-x]'))) return closeTab(tabs[n.dataset.x]);
  if ((n = q('[data-tab]'))) return tabs[n.dataset.tab] !== T && showTab(tabs[n.dataset.tab]);
  if ((n = q('[data-tw]'))) return toggleTree(n.dataset.tw);
  if (q('[data-more]')) { const r = q('[data-more]').getBoundingClientRect(); return menu(r.left, r.bottom + 4, $('crumbs').more.map(p => ['folder', base(p), () => go(p)])); }
  if (q('[data-trash]')) return attempt('open_special', { what: 'trash' });
  if (q('#star')) return toggleFav();
  if (q('[data-favhead]')) { cfg.favOpen = !cfg.favOpen; save(); return side(); }
  if ((n = q('[data-file]'))) return attempt('open_path', { path: n.dataset.file });
  if ((n = q('[data-go]'))) { if (ev.metaKey) return addTab(n.dataset.go, false); go(n.dataset.go); return box.focus(); }
  if ((n = q('[data-eject]'))) return attempt('eject', { path: n.dataset.eject }).then(() => refresh());
  if (q('[data-privacy]')) return attempt('open_special', { what: 'privacy' });
  if ((n = q('[data-sort]'))) return setSort(n.dataset.sort);
  if ((n = q('[data-menu]'))) { const r = n.getBoundingClientRect(); return menu(r.left, r.bottom + 4, { new: newItems, sort: sortItems, view: viewItems }[n.dataset.menu]()); }
  if ((n = q('[data-cmd]'))) return CMD[n.dataset.cmd]();
  if (q('#newtab')) return addTab(places[0].path);
  if (q('#qx')) return clearSearch();
  if (q('#crumbs')) editPath();
});
addEventListener('dblclick', ev => { const n = ev.target.closest('[data-vol]'); if (n && !ev.target.closest('button')) go(n.dataset.vol); });

/* ---------- Ô đường dẫn ---------- */
function editPath() {
  const i = $('path');
  i.value = T.path === PC ? '' : T.path;
  $('crumbs').hidden = true; i.hidden = false; i.focus(); i.select();
}
const stopEdit = () => { $('path').hidden = true; $('crumbs').hidden = false; };
$('path').addEventListener('blur', stopEdit);
$('path').addEventListener('keydown', async e => {
  e.stopPropagation();
  if (e.key === 'Escape') { stopEdit(); box.focus(); }
  if (e.key !== 'Enter' || e.isComposing || !e.target.value.trim()) return;
  const r = await attempt('resolve', { input: e.target.value, base: T.path === PC ? '/' : T.path });
  if (!r) return;
  stopEdit(); box.focus();
  if (r.is_dir) go(r.path); else go(parent(r.path), { pick: [r.path] });
});
$('q').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') clearSearch(); if (e.key === 'ArrowDown') { box.focus(); select(0); } });

/* ---------- Thanh bên ---------- */
const sideRow = (p, name, icon, d, tree) => `<div class="sd" data-go="${esc(p)}" ${p === PC ? '' : `data-drop="${esc(p)}"`} style="padding-left:${4 + d * 14}px" title="${esc(p === PC ? name : p)}">${tree ? `<button class="tw${open.has(p) ? ' o' : ''}" data-tw="${esc(p)}" aria-label="${_('Mở rộng')}">${ic('chev')}</button>` : '<span class="tw"></span>'}${icon}<span class="t">${esc(name)}</span></div>`;
const branch = (p, d) => !open.has(p) ? '' : (kids.get(p) || []).map(e => sideRow(e.path, e.name, FOLDER, d, true) + branch(e.path, d + 1)).join('');
async function side() {
  await Promise.all([...open].filter(p => p !== PC && !kids.has(p)).map(async p => {
    try {
      const l = await invoke('list_dir', { path: p, hidden: cfg.hidden });
      kids.set(p, l.filter(e => e.is_dir && !e.is_package).sort((a, b) => coll.compare(a.name, b.name)));
    } catch { kids.set(p, []); }
  }));
  const favs = `<div class="favs" data-favs><div class="sd hd" data-favhead><button class="tw${cfg.favOpen ? ' o' : ''}" aria-label="${_('Thu gọn hoặc mở Yêu thích')}">${ic('chev')}</button>${ic('star')}<span class="t">${_('Yêu thích')}</span></div>` +
    (!cfg.favOpen ? '' : cfg.favs.map((f, i) => f.dir
      ? sideRow(f.path, label(f.path), FOLDER, 1).replace('<div ', `<div draggable="true" data-fi="${i}" `)
      : `<div class="sd" draggable="true" data-fi="${i}" data-file="${esc(f.path)}" style="padding-left:18px" title="${esc(f.path)}"><span class="tw"></span>${fileIcon({ name: base(f.path), is_package: /\.app$/i.test(f.path) })}<span class="t">${esc(base(f.path))}</span></div>`).join('') ||
      `<p>${_('Kéo thư mục hoặc file vào đây')}</p>`) + '</div><hr>';
  $('side').innerHTML = favs + places.map(p => sideRow(p.path, p.name, ic(p.id), 0)).join('') +
    `<div class="sd" data-trash style="padding-left:4px"><span class="tw"></span>${ic('trash')}<span class="t">${_('Thùng rác')}</span></div><hr>` +
    sideRow(PC, _('Máy Mac này'), ic('pc'), 0, true) + (open.has(PC) ? vols.map(v => sideRow(v.path, v.name, ic('disk'), 1, true) + branch(v.path, 2)).join('') : '');
  sideMark();
}
const sideMark = () => { let hit = false; document.querySelectorAll('.sd').forEach(n => { const on = !hit && n.dataset.go === T.path; hit ||= on; n.classList.toggle('on', on); }); };
function toggleTree(p) { if (!open.delete(p)) { open.add(p); kids.delete(p); } side(); }
$('split').addEventListener('mousedown', e => {
  e.preventDefault();
  const mv = m => { cfg.side = Math.max(140, Math.min(440, m.clientX)); $('side').style.width = cfg.side + 'px'; };
  addEventListener('mousemove', mv);
  addEventListener('mouseup', () => { removeEventListener('mousemove', mv); save(); }, { once: true });
});

/* ---------- Kéo thả ---------- */
box.addEventListener('dragstart', ev => {
  const n = ev.target.closest?.('.it');
  if (!n) return;
  dragging = [...T.sel];
  ev.dataTransfer.effectAllowed = 'copyMove';
  ev.dataTransfer.setData('text/plain', dragging.join('\n'));
});
let favDrag = null; // vị trí mục yêu thích đang được kéo để sắp lại
$('side').addEventListener('dragstart', ev => {
  const n = ev.target.closest?.('[data-fi]');
  if (!n) return;
  favDrag = +n.dataset.fi;
  ev.dataTransfer.effectAllowed = 'move';
  ev.dataTransfer.setData('text/plain', cfg.favs[favDrag].path);
});
let hot = null;
const heat = n => { if (hot !== n) { hot?.classList.remove('drop'); hot = n; hot?.classList.add('drop'); } };
const dropAt = ev => {
  if (favDrag !== null) return ev.target.closest('[data-fi],[data-favs]');
  if (!dragging) return null;
  const n = ev.target.closest('[data-drop]');
  if (n && n.dataset.drop !== PC && !dragging.includes(n.dataset.drop)) return n;
  return ev.target.closest('[data-favs]'); // thả vào vùng Yêu thích là thêm lối tắt, không di chuyển file
};
addEventListener('dragover', ev => {
  const n = dropAt(ev);
  heat(n);
  if (n) { ev.preventDefault(); ev.dataTransfer.dropEffect = ev.altKey && favDrag === null ? 'copy' : 'move'; }
});
addEventListener('drop', ev => {
  ev.preventDefault();
  const n = dropAt(ev), paths = dragging, from = favDrag;
  heat(null); dragging = favDrag = null;
  if (n && from !== null) {
    const [f] = cfg.favs.splice(from, 1);
    cfg.favs.splice(n.dataset.fi === undefined ? cfg.favs.length : +n.dataset.fi, 0, f);
    return favDone();
  }
  if (n && n.dataset.drop === undefined) return addFavs(view.filter(e => paths.includes(e.path)).map(favOf));
  if (n) transfer(paths, n.dataset.drop, !ev.altKey);
});
addEventListener('dragend', () => { heat(null); dragging = favDrag = null; });

/* ---------- Bàn phím ---------- */
const tabBy = d => showTab(tabs[(tabs.indexOf(T) + d + tabs.length) % tabs.length]);
let typed = '', typedT;
addEventListener('keydown', e => {
  if (e.isComposing || document.querySelector('.veil')) return;
  const inInput = e.target.tagName === 'INPUT';
  // Nhận cả ⌘ lẫn Ctrl để thói quen Windows vẫn dùng được.
  const mod = e.metaKey || e.ctrlKey, alt = e.altKey, sh = e.shiftKey, k = e.key, c = e.code;
  const hit = f => { e.preventDefault(); f(); };
  if (k === 'Escape') { if (menuEl) return closeMenu(); if (T.query) return clearSearch(); if (clip?.cut) { clip = null; paint(); tools(); } return; }
  if (mod && c === 'KeyT') return hit(() => addTab(places[0].path));
  if (mod && c === 'KeyW') return hit(() => closeTab(T));
  if (e.ctrlKey && k === 'Tab') return hit(() => tabBy(sh ? -1 : 1));
  if (mod && c === 'KeyF' || k === 'F3') return hit(() => { $('q').focus(); $('q').select(); });
  if (mod && c === 'KeyL' || alt && c === 'KeyD' || k === 'F4') return hit(editPath);
  if (mod && c === 'KeyR' || k === 'F5') return hit(CMD.refresh);
  if (inInput) return;
  if (mod && c === 'KeyD') return hit(toggleFav);
  if ((alt || mod) && k === 'ArrowUp') return hit(up);
  if (alt && k === 'ArrowLeft' || mod && c === 'BracketLeft') return hit(CMD.back);
  if (alt && k === 'ArrowRight' || mod && c === 'BracketRight') return hit(CMD.forward);
  if (mod && sh && c === 'KeyN') return hit(() => create(true));
  if (mod && sh && c === 'Period') return hit(toggleHidden);
  if (mod && sh && c === 'KeyC') return hit(() => T.sel.size && copyPath([...T.sel]));
  if (mod && c === 'KeyA') return hit(() => { T.sel = new Set(view.map(x => x.path)); mark(); });
  if (mod && c === 'KeyC') return hit(CMD.copy);
  if (mod && c === 'KeyX') return hit(CMD.cut);
  if (mod && c === 'KeyV') return hit(CMD.paste);
  if (k === 'Delete' || mod && k === 'Backspace') return hit(trash);
  if (k === 'Backspace') return hit(CMD.back);
  if (k === 'F2') return hit(rename);
  if (alt && k === 'Enter') return hit(() => T.sel.size && props());
  if (e.target.closest('button')) return; // để Enter và Space bấm nút như thường
  if (k === 'Enter' || mod && k === 'ArrowDown') return hit(() => T.sel.size && openItems(selected()));
  if (k === ' ' && !typed) return hit(() => T.sel.size && attempt('quick_look', { path: selected()[0].path }));
  if (!view.length) return;
  const g = geo(), i = view.findIndex(x => x.path === T.focus), page = Math.max(1, Math.floor(box.clientHeight / g.h) - 1) * g.cols;
  const to = { ArrowDown: i + g.cols, ArrowUp: i - g.cols, ArrowRight: g.w ? i + 1 : null, ArrowLeft: g.w ? i - 1 : null, Home: 0, End: view.length - 1, PageDown: i + page, PageUp: i - page }[k];
  if (to != null) return hit(() => { const j = i < 0 ? (k === 'End' ? view.length - 1 : 0) : Math.max(0, Math.min(view.length - 1, to)); select(j, { range: sh }); reveal(view[j].path); });
  if (k.length === 1 && !mod && !alt) { // gõ chữ để nhảy tới file
    clearTimeout(typedT); typedT = setTimeout(() => { typed = ''; }, 800);
    typed += k.toLowerCase();
    const same = [...typed].every(x => x === typed[0]), s = same ? typed[0] : typed, from = i + (same ? 1 : 0);
    for (let n = 0; n < view.length; n++) {
      const j = (Math.max(0, from) + n) % view.length;
      if (view[j].name.normalize('NFC').toLowerCase().startsWith(s)) { hit(() => { select(j); reveal(view[j].path); }); break; }
    }
  }
});
// Dự phòng: nếu menu Edit của macOS giữ mất phím tắt thì vẫn nhận được các sự kiện này.
for (const n of ['copy', 'cut', 'paste']) document.addEventListener(n, e => { if (e.target.tagName !== 'INPUT') { e.preventDefault(); CMD[n](); } });

/* ---------- Tự làm mới khi thư mục đổi ---------- */
async function poll() {
  if (document.hidden || renaming || dragging || T.query || T.path === PC || T.error) return;
  const t = T, s = await invoke('dir_stamp', { path: t.path });
  if (t === T && s !== t.stamp && !renaming && !dragging) refresh();
}
setInterval(poll, 2000);

/* ---------- Khởi động ---------- */
(async () => {
  for (const b of document.querySelectorAll('[data-cmd]')) b.innerHTML = ic(b.dataset.cmd.replace('v-', ''));
  for (const [k, i, n] of [['new', 'plus', _('Mới')], ['sort', 'sort', _('Sắp xếp')], ['view', 'large', _('Xem')]]) document.querySelector(`[data-menu="${k}"]`).innerHTML = ic(i) + n + ic('down');
  $('newtab').innerHTML = ic('plus'); $('star').innerHTML = ic('star'); $('sico').innerHTML = ic('search'); $('qx').innerHTML = ic('x');
  $('side').style.width = cfg.side + 'px';
  document.documentElement.lang = LANG;
  for (const a of ['title', 'placeholder', 'aria-label']) document.querySelectorAll(`[${a}]`).forEach(n => n.setAttribute(a, _(n.getAttribute(a))));
  await invoke('set_lang', { en: LANG === 'en' });
  places = await invoke('places');
  vols = await invoke('volumes');
  open.add(PC);
  tabs = (cfg.tabs.length ? cfg.tabs : [places[0].path]).map(newTab);
  showTab(tabs[0]);
  side(); box.focus();
})();
