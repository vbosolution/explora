# Explora

**A file manager for macOS that works the way Windows users expect.** Up button, address bar you can type in, real cut and paste, tabs, F2 to rename, Enter to open. Built with Rust and Tauri 2. The interface is currently in Vietnamese.

Trình quản lý file cho macOS, dành cho người quen dùng Windows và thấy Finder bất tiện: có nút lên thư mục cha, thanh địa chỉ gõ được, cắt/dán thật, tab, F2 đổi tên, Enter để mở.

![Explora](docs/screenshot.png)

*Ảnh chụp bản chạy thử trên Linux, trên Mac sẽ có ba nút cửa sổ ở góc trái. / Screenshot from a Linux test build.*

## Quick start (English)

Requires Apple's Command Line Tools (`xcode-select --install`). The script offers to install Rust if it is missing.

```bash
git clone https://github.com/vbosolution/explora.git
cd explora
bash build-mac.sh
```

There is no prebuilt download yet. Built and used on an Apple silicon Mac mini (M1); Intel Macs are untested.

## Tính năng

- Nút lên thư mục cha, đi được tới trang "Máy Mac này" liệt kê các ổ đĩa
- Thanh địa chỉ dạng breadcrumb, bấm vào để gõ hoặc dán đường dẫn
- Yêu thích: ghim thư mục, file, app; kéo thả để sắp xếp
- Tab, cây thư mục, xem dạng chi tiết hoặc biểu tượng lớn
- Tìm kiếm tiếng Việt không cần gõ dấu
- Khi thay thế file trùng tên, bản cũ vào Thùng rác chứ không bị ghi đè
- Menu chuột phải: mở Terminal tại đây, chép đường dẫn, xem nhanh, hiện trong Finder

## Cài đặt

Đã build và chạy trên Mac mini M1. Máy Mac dùng chip Intel chưa được thử.

1. Cài Xcode Command Line Tools: `xcode-select --install`
2. Rust: chưa có thì script sẽ hỏi để cài; đã có thì nên chạy `rustup update` trước
3. Tải mã nguồn về rồi build:

   ```bash
   git clone https://github.com/vbosolution/explora.git
   cd explora
   bash build-mac.sh
   ```

Nếu bị báo không có quyền ở một thư mục: System Settings > Privacy & Security > Full Disk Access,
bật Explora rồi mở lại app. App được ký ad-hoc, nên sau mỗi lần build lại có thể phải bật lại quyền này.

## Phím tắt

Hầu hết phím tắt nhận cả ⌘ lẫn Ctrl.

| Phím | Tác dụng |
|---|---|
| ⌥↑ hoặc ⌘↑ | Lên thư mục cha |
| ⌥← / ⌥→, Backspace | Quay lại / tiến |
| Enter / F2 | Mở / đổi tên |
| ⌘X ⌘C ⌘V | Cắt, sao chép, dán |
| Delete hoặc ⌘⌫ | Đưa vào Thùng rác |
| ⌘D | Thêm hoặc bỏ thư mục đang mở khỏi Yêu thích |
| ⌘L, ⌘F | Gõ đường dẫn, tìm kiếm |
| ⌘T, ⌘W, Ctrl+Tab | Tab mới, đóng tab, chuyển tab |
| ⇧⌘N, ⇧⌘. | Thư mục mới, hiện file ẩn |
| ⇧⌘C | Chép đường dẫn |
| Space, ⌥Enter | Xem nhanh, thuộc tính |

Kéo thư mục hoặc file vào mục Yêu thích ở thanh bên để tạo lối tắt, kéo các mục trong đó để đổi thứ tự.

Kéo thả vào thư mục là di chuyển, giữ ⌥ khi thả là sao chép.

## Chưa có

- Sao chép/dán và kéo thả file qua lại với Finder hay app khác
- Hoàn tác (Undo)

## Sửa code

- `ui/`: giao diện (`app.js` xử lý, `icons.js` biểu tượng và loại file, `style.css`)
- `src-tauri/src/fsops.rs`: copy, move, tìm kiếm, kèm test
- `src-tauri/src/main.rs`: các lệnh mà giao diện gọi qua `invoke`

Chạy thử: `npx @tauri-apps/cli@2 dev`. Chạy test: `cd src-tauri && cargo test`.

## Giấy phép

[MIT](LICENSE). Dự án độc lập, không liên quan tới Microsoft hay Apple.
