# Explora

**English** | [Tiếng Việt](README.vi.md)

A file manager for macOS that works the way Windows users expect: a real Up button, an address bar you can type in, proper cut and paste, tabs, F2 to rename and Enter to open. Built with Rust and Tauri 2. The interface is in English and Vietnamese.

![Explora](docs/screenshot.png)

*Screenshot from a Linux test build. On a Mac the window buttons sit at the top left.*

## Features

- Up button that goes all the way to a "This Mac" page listing your disks
- Breadcrumb address bar; click it to type or paste a path
- Favorites for folders, files and apps; drag to add or reorder
- Tabs, folder tree, and three views: details, large icons and Finder-style columns with a preview
- Batch rename: replace text, add text or number, with a live preview
- Spring-loaded folders: hold a dragged file over a folder or tab to open it
- Search that ignores accents unless you type them
- Replacing a file moves the old one to the Trash instead of overwriting it
- Right-click: open Terminal here, copy path, Quick Look, show in Finder

## Install

Built and used on an M1 Mac mini. Intel Macs are untested.

### Download

1. Get `Explora-macOS.zip` from [Releases](https://github.com/vbosolution/explora/releases/latest), unzip it and drag `Explora.app` to Applications.
2. Open it. The app is not notarized by Apple, so macOS blocks it the first time. Choose **Done**, go to **System Settings > Privacy & Security**, scroll down and click **Open Anyway**.

If you would rather not bypass that warning, build it yourself.

### Build from source

Needs Apple's Command Line Tools (`xcode-select --install`) and Rust. The script offers to install Rust if it is missing.

```bash
git clone https://github.com/vbosolution/explora.git
cd explora
bash build-mac.sh
```

### Folder access

If a folder says access was not allowed, turn on Explora in **System Settings > Privacy & Security > Full Disk Access** and reopen the app. After installing a new version you may need to do this again.

## Shortcuts

Most shortcuts accept both ⌘ and Ctrl.

| Keys | Action |
|---|---|
| ⌥↑ or ⌘↑ | Up to parent folder |
| ⌥← / ⌥→, Backspace | Back / forward |
| Enter / F2 | Open / rename (F2 with several items selected renames them all) |
| ⌘1 ⌘2 ⌘3 | Large icons, details, columns |
| ← / → | Previous / next level in column view |
| ⌘X ⌘C ⌘V | Cut, copy, paste |
| Delete or ⌘⌫ | Move to Trash |
| ⌘D | Add or remove the current folder in Favorites |
| ⌘L, ⌘F | Type a path, search |
| ⌘T, ⌘W, Ctrl+Tab | New tab, close tab, switch tab |
| ⇧⌘N, ⇧⌘. | New folder, show hidden files |
| ⇧⌘C | Copy path |
| Space, ⌥Enter | Quick Look, properties |

Dropping files on a folder moves them; hold ⌥ to copy.

## Not there yet

- Copy, paste and drag between Explora and Finder or other apps
- Undo

## Code

- `ui/`: plain HTML, CSS and JavaScript, no build step. Strings are in Vietnamese with English versions in `i18n.js`
- `src-tauri/src/fsops.rs`: copy, move and search, with tests
- `src-tauri/src/main.rs`: commands the interface calls

Run it with `npx @tauri-apps/cli@2 dev` and test with `cd src-tauri && cargo test`.

## License

[MIT](LICENSE). An independent project, not affiliated with Microsoft or Apple.
