# Explora

[English](README.md) | **Tiếng Việt**

Trình quản lý file cho macOS, dành cho người quen dùng Windows và thấy Finder bất tiện: có nút lên thư mục cha, thanh địa chỉ gõ được, cắt/dán thật, tab, F2 đổi tên, Enter để mở. Viết bằng Rust và Tauri 2.

![Explora](docs/screenshot-vi.png)

*Ảnh chụp bản chạy thử trên Linux. Trên Mac sẽ có ba nút cửa sổ ở góc trái.*

## Tính năng

- Nút lên thư mục cha, đi được tới trang "Máy Mac này" liệt kê các ổ đĩa
- Thanh địa chỉ dạng breadcrumb, bấm vào để gõ hoặc dán đường dẫn
- Yêu thích: ghim thư mục, file, app; kéo thả để sắp xếp
- Tab, cây thư mục, ba dạng xem: chi tiết, biểu tượng lớn và dạng cột kiểu Finder có xem trước
- Đổi tên hàng loạt: thay chữ, thêm chữ hoặc đánh số, xem trước kết quả ngay
- Kéo file và giữ trên thư mục hoặc tab một lúc thì mở ra để thả sâu hơn
- Tìm kiếm tiếng Việt không cần gõ dấu
- Khi thay thế file trùng tên, bản cũ vào Thùng rác chứ không bị ghi đè
- Menu chuột phải: mở Terminal tại đây, chép đường dẫn, xem nhanh, hiện trong Finder

## Cài đặt

Đã build và chạy trên Mac mini M1. Máy Mac dùng chip Intel chưa được thử.

### Tải bản có sẵn

1. Tải `Explora-macOS.zip` ở trang [Releases](https://github.com/vbosolution/explora/releases/latest), giải nén, kéo `Explora.app` vào Applications.
2. Mở app. Vì app chưa được Apple chứng thực (notarize), macOS sẽ chặn lần đầu. Chọn **Done**, vào **System Settings > Privacy & Security**, kéo xuống và bấm **Open Anyway**.

Nếu không muốn bỏ qua cảnh báo, bạn có thể tự build từ mã nguồn.

### Tự build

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
| Enter / F2 | Mở / đổi tên (chọn nhiều mục rồi F2 để đổi tên hàng loạt) |
| ⌘1 ⌘2 ⌘3 | Biểu tượng lớn, chi tiết, cột |
| ← / → | Lùi / tiến một cấp trong dạng cột |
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

## Ngôn ngữ

Lần đầu mở, app chọn tiếng Việt hoặc tiếng Anh theo ngôn ngữ máy. Đổi lại trong menu **Xem**.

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
