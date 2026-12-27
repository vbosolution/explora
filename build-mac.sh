#!/bin/bash
# Build Explora.app trên máy Mac. Chạy: bash build-mac.sh
set -euo pipefail
cd "$(dirname "$0")"
exec > >(tee build.log) 2>&1   # giữ nhật ký để tra lỗi
[ "$(uname)" = Darwin ] || { echo "Script này chỉ chạy trên macOS."; exit 1; }
if ! xcode-select -p >/dev/null 2>&1; then
  echo "Thiếu Xcode Command Line Tools. Chạy lệnh sau, đợi cài xong rồi chạy lại script:"
  echo "  xcode-select --install"; exit 1
fi
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
if ! command -v cargo >/dev/null; then
  read -r -p "Máy chưa có Rust. Cài bản chính thức từ rustup.rs vào ~/.cargo? [y/N] " a
  [[ "$a" =~ ^[Yy]$ ]] || { echo "Đã dừng. Chưa cài gì."; exit 1; }
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
  . "$HOME/.cargo/env"
fi
echo "Đang build, lần đầu sẽ mất vài phút..."
if command -v npx >/dev/null; then
  npx --yes @tauri-apps/cli@2 build
else
  cargo tauri --version >/dev/null 2>&1 || cargo install tauri-cli --version "^2" --locked
  cargo tauri build
fi
APP="src-tauri/target/release/bundle/macos/Explora.app"
[ -d "$APP" ] || { echo "Không thấy $APP"; exit 1; }
echo "Xong: $PWD/$APP"
read -r -p "Chép vào /Applications và mở luôn? [y/N] " a
if [[ "$a" =~ ^[Yy]$ ]]; then
  pkill -x explora || true   # đóng bản đang chạy để mở đúng bản mới
  sleep 1
  rm -rf /Applications/Explora.app
  ditto "$APP" /Applications/Explora.app
  open /Applications/Explora.app
fi
