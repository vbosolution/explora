'use strict';
const L = {
  back: 'M13 8H3M7 4 3 8l4 4', forward: 'M3 8h10M9 4l4 4-4 4', up: 'M8 13V3M4 7l4-4 4 4',
  refresh: 'M13 8a5 5 0 1 1-1.6-3.7M13 2v3h-3', plus: 'M8 3v10M3 8h10', x: 'M4 4l8 8M12 4l-8 8',
  chev: 'M6 4l4 4-4 4', down: 'M4 6l4 4 4-4', search: 'M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9M10.5 10.5 14 14',
  cut: 'M5 10.5 11.5 2M11 10.5 4.5 2M4 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  copy: 'M6 5h7v9H6zM3 11V2h7', paste: 'M5.5 3H3v11h10V3h-2.5M5.5 2h5v2.5h-5z',
  rename: 'M9 5H2v6h7M12 5h2v6h-2M10.5 2v12M9 2h3M9 14h3', trash: 'M2.5 4h11M6 4V2.5h4V4M4 4l.7 10h6.6L12 4M6.7 7v4.5M9.3 7v4.5',
  sort: 'M5 3v10M2.5 10.5 5 13l2.5-2.5M11 13V3M8.5 5.5 11 3l2.5 2.5', details: 'M2 4h12M2 8h12M2 12h12',
  large: 'M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z',
  cols: 'M2 3h12v10H2zM6 3v10M10 3v10', home: 'M2.5 7.5 8 2.5l5.5 5V14h-4v-4h-3v4h-4z', desktop: 'M2 3h12v8H2zM5.5 14h5M8 11v3',
  downloads: 'M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10', documents: 'M4 2h5l3 3v9H4zM6 8h4M6 11h4',
  pictures: 'M2 3h12v10H2zM2.5 12l4-4.5 3 3 1.8-1.8L13.5 11', music: 'M6 12V3l7-1v9M4.3 13.7a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4M11.3 12.7a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4',
  movies: 'M2 3h12v10H2zM5 3v10M11 3v10M2 8h12', apps: 'M8 2l5.5 3v6L8 14l-5.5-3V5zM2.5 5 8 8l5.5-3M8 8v6',
  pc: 'M2 3h12v8H2zM5 13.5h6', disk: 'M2 9.5 4 4h8l2 5.5V13H2zM2 9.5h12M11 11.3h.5', star: 'M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.800 2-.000 0 .7-4.300-3.100-3 4.300-.6z',
  open: 'M9 3h4v4M13 3 7.5 8.5M7 4H3v9h9V9', eye: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  term: 'M2 3h12v10H2zM4.5 6l2 2-2 2M8.5 10.5h3', link: 'M7 9l2-2M6 7 4 9a2 2 0 0 0 3 3l2-2M10 9l2-2a2 2 0 0 0-3-3L7 6',
  info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12M8 7.3V11M8 5v.2', eject: 'M3 9.5 8 4l5 5.5zM3 12.5h10', check: 'M3 8.5 6.5 12 13 4.5',
  folder: 'M2 4h4.5L8 5.5h6V13H2z', box: 'M2 5l6-3 6 3v6l-6 3-6-3zM2 5l6 3 6-3M8 8v6', lock: 'M4 7h8v7H4zM5.5 7V5a2.5 2.5 0 0 1 5 0v2',
};
const ic = n => `<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="${L[n]}"/></svg>`;

const KIND = {};
const add = (k, s) => s.split(' ').forEach(e => { KIND[e] = k; });
add('image', 'jpg jpeg png gif webp heic heif bmp tif tiff svg ico avif psd ai raw cr2 nef dng');
add('audio', 'mp3 wav aif aiff flac m4a ogg opus mid midi rpp');
add('video', 'mp4 mov mkv avi webm m4v wmv');
add('pdf', 'pdf'); add('doc', 'doc docx rtf txt md pages odt log'); add('sheet', 'xls xlsx csv tsv numbers ods');
add('slide', 'ppt pptx key odp'); add('zip', 'zip rar 7z gz tar tgz xz bz2 dmg iso rbz');
add('code', 'rb js mjs ts tsx jsx html htm css json rs py c h cpp hpp swift go java sh zsh command yml yaml toml xml sql php lua');
add('three', 'skp dwg dxf dae obj stl 3ds fbx glb gltf step stp ifc blend skb');
const LOOK = {
  image: ['#0f8b8d', 'Hình ảnh', 'image'], audio: ['#b5479b', 'Âm thanh', 'audio'], video: ['#6a4bc4', 'Video', 'video'], pdf: ['#c8362c', 'Tài liệu', 'document'],
  doc: ['#2b66c4', 'Văn bản', 'document'], sheet: ['#1f7a45', 'Bảng tính', 'spreadsheet'], slide: ['#c9571c', 'Trình chiếu', 'presentation'], zip: ['#8a6a1f', 'File nén', 'archive'],
  code: ['#4a5a70', 'Mã nguồn', 'source file'], three: ['#b03a48', 'Mô hình 3D', '3D model'],
};
const extOf = n => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : ''; };
const FOLDER = '<svg class="fi" viewBox="0 0 48 48" aria-hidden="true"><path fill="#d9961f" d="M4 12a4 4 0 0 1 4-4h11l5 5h16a4 4 0 0 1 4 4v8H4z"/><path fill="#ffd269" d="M4 20a4 4 0 0 1 4-4h32a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path fill="#f3b63f" d="M4 34v2a4 4 0 0 0 4 4h32a4 4 0 0 0 4-4v-2z"/></svg>';
const APP = '<svg class="fi" viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="5" width="38" height="38" rx="9" fill="#5a78a6"/><path d="M24 13l10 5.5v11L24 35l-10-5.5v-11zM14 18.500l10 5.500 10-5.500M24 24v11" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/></svg>';
function fileIcon(e) {
  if (e.is_package) return APP;
  if (e.is_dir) return FOLDER;
  const x = extOf(e.name), k = LOOK[KIND[x]], tag = x && x.length < 5 ? x.toUpperCase() : '';
  const c = k ? k[0] : '#7b8794';
  return `<svg class="fi" viewBox="0 0 48 48" aria-hidden="true"><path fill="#fff" stroke="#aeb6c0" stroke-width="1.500" d="M11 4h18l9 9v29a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path fill="#d5dae0" d="M29 4v9h9z"/>` +
    (tag ? `<rect x="5" y="25" width="34" height="14" rx="3" fill="${c}"/><text x="22" y="35.500" text-anchor="middle" font-size="${tag.length > 3 ? 10 : 11.5}" font-weight="700" fill="#fff">${esc(tag)}</text>` : '<path stroke="#aeb6c0" stroke-width="2" d="M15 22h17M15 28h17M15 34h11"/>') + '</svg>';
}
function kindName(e) {
  if (e.is_package) return extOf(e.name) === 'app' ? _('Ứng dụng') : _('Gói {0}', extOf(e.name).toUpperCase());
  if (e.is_dir) return e.is_symlink ? _('Lối tắt thư mục') : _('Thư mục');
  const x = extOf(e.name), k = LOOK[KIND[x]];
  if (LANG === 'en') return (x ? x.toUpperCase() + ' ' : '') + (k ? k[2] : 'file');
  return (k ? k[1] : 'File') + (x ? ' ' + x.toUpperCase() : '');
}
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
