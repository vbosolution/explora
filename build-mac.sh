#!/bin/bash
# Build Explora.app trên máy Mac. Chạy: bash build-mac.sh
set -euo pipefail
cd "$(dirname "$0")"
exec > >(tee build.log) 2>&1   # giữ nhật ký để tra lỗi
[ "$(uname)" = Darwin ] || { echo "Script này chỉ chạy trên macOS. / This script only runs on macOS."; exit 1; }
if ! xcode-select -p >/dev/null 2>&1; then
  echo "Thiếu Xcode Command Line Tools. Chạy lệnh sau rồi chạy lại script. / Run this, then run the script again:"
  echo "  xcode-select --install"; exit 1
fi
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
if ! command -v cargo >/dev/null; then
  read -r -p "Máy chưa có Rust. Cài từ rustup.rs? / Rust is missing. Install it from rustup.rs? [y/N] " a
  [[ "$a" =~ ^[Yy]$ ]] || { echo "Đã dừng, chưa cài gì. / Stopped, nothing installed."; exit 1; }
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
  . "$HOME/.cargo/env"
fi
echo "Đang build, lần đầu mất vài phút... / Building, the first run takes a few minutes..."
if command -v npx >/dev/null; then
  npx --yes @tauri-apps/cli@2 build
else
  cargo tauri --version >/dev/null 2>&1 || cargo install tauri-cli --version "^2" --locked
  cargo tauri build
fi
APP="src-tauri/target/release/bundle/macos/Explora.app"
[ -d "$APP" ] || { echo "Không thấy / Not found: $APP"; exit 1; }
echo "Xong / Done: $PWD/$APP"
read -r -p "Chép vào /Applications và mở luôn? / Copy to /Applications and open? [y/N] " a
if [[ "$a" =~ ^[Yy]$ ]]; then
  pkill -x explora || true   # đóng bản đang chạy để mở đúng bản mới
  sleep 1
  rm -rf /Applications/Explora.app
  ditto "$APP" /Applications/Explora.app
  open /Applications/Explora.app
fi
