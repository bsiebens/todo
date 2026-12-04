# Desktop app (Windows, macOS, Linux)

The desktop app is the same app as the web version, packaged with [Tauri](https://tauri.app). It adds:

- **Tray icon** (menu bar on a Mac): click it for a menu with *Open ToDo*, *New task…*, today's Focus list (click a task to open it; ▶ marks the ones in progress, and *N more…* or *Plan today…* opens Focus), *Where you are* (Automatic, Home or Office), *Sync now*, *Settings…* and *Quit ToDo*. On Windows a double-click on the icon opens the window. The menu lists no tasks until this computer is signed in.
- **Closing keeps it running.** The window's close button hides ToDo to the tray so reminders keep coming. `Ctrl+Q` (`⌘Q`) or the tray menu quits. You can switch this off under Settings > Desktop app.
- **Quick add from anywhere:** `Ctrl+Alt+N` (`⌘⌥N` on a Mac), or *New task…* in the tray menu, opens a small one-line panel on top of whatever app you are in (frosted and rounded on a Mac, Mica on Windows 11, following ToDo's light or dark theme). Type the task and press `Enter`: it goes to the Inbox and the window closes. `Esc` (or clicking elsewhere) cancels. The quick-add words still work, so `Call accountant fri 14:00 !high #finance @Work/Admin` sets the date, priority, tag and project; the line under the box shows where the task will go. The main window doesn't come up. Change or clear the shortcut under Settings > Desktop app.
- **Reminders as system notifications**, at the due time (or the lead time before it) and a morning summary, using the same reminder settings as your other devices. They work without the sync server too, but only while ToDo runs (in the window or the tray).
- **Start at login** (optional), straight into the tray.
- **One copy at a time:** opening ToDo again brings the running window to the front.

Tasks are stored in a SQLite file in the app's data folder:

| System | Folder |
| --- | --- |
| Windows | `%APPDATA%\org.siebens.todo` |
| macOS | `~/Library/Application Support/org.siebens.todo` |
| Linux | `~/.local/share/org.siebens.todo` |

## Syncing with your server

The app stays locked until it is connected to your server. When it opens, type your server's address (for example `https://todo.your-domain`) and press Connect. Then sign in with a one-time code: on a signed-in device open Settings > Sync > *Show a one-time code*. (Passkeys can't be used from the desktop app, because they are tied to your server's web address. Add them in the browser or on your phone.)

The server allows the desktop app's requests out of the box (origins `tauri://localhost` and `https://tauri.localhost`); no server change is needed beyond updating to this version. Use an `https://` address: Windows blocks plain `http://` from the app.

## Getting the installers

Every version is published on the repository's **Releases** page (Code > Releases, on the right of the repository page). Each release has:

- **Windows:** `ToDo_x.y.z_x64-setup.exe` installs for your user only, without admin rights. The `.msi` is there too if IT prefers it.
- **macOS:** `ToDo_x.y.z_universal.dmg` (Apple silicon and Intel).
- **Linux:** `.AppImage` and `.deb`.

The installers are not code-signed yet. Windows SmartScreen shows "Windows protected your PC": choose *More info > Run anyway*. On a Mac, right-click the app and choose *Open* the first time. A locked-down office PC may refuse unsigned programs; the web app keeps working there either way.

Settings > Data shows the version you are running.

### Updates

From 0.8.0 the app asks GitHub for the latest release a few seconds after it starts and every 6 hours. When a newer version is out, a line at the top of the window offers **Download** (the installer for your system, opened in your browser), **What's new** (the release page) and **Later** (hides it for that version). If notifications are on, you also get one notification per new version. Run the installer over the existing app; your tasks and sign-in stay. Settings > Desktop app > Updates shows the result of the last check, has **Check now**, and can turn automatic checks off. The check only reads the public release list; nothing about you or your tasks is sent.

## Releasing a new version

The version lives in `package.json` and is copied into the desktop app's Rust package (`src-tauri/Cargo.toml`) by `scripts/sync-version.mjs`. The app reads it at build time, so one number covers the web app, the installers and the tag. Use [semantic versioning](https://semver.org): `patch` for fixes, `minor` for new features, `major` for changes that need you to do something (for example a server update that older apps can't sync with).

From an up-to-date `main`:

```sh
npm version minor          # or patch / major / 1.4.0: bumps package.json, syncs Cargo, commits, tags v1.4.0
git push --follow-tags     # pushes the commit and the tag
```

The tag starts the **Desktop app** workflow. It checks that the tag matches the version, builds Windows, macOS and Linux (about 15 minutes), then publishes a GitHub Release named after the tag with the installers attached and notes listing the merged pull requests. If the tag doesn't match `package.json`, the build stops before anything is published.

For a test build without a release, run **Actions > Desktop app > Run workflow**. The installers are then under **Artifacts** at the bottom of that run's page (kept for 90 days).

## Developing

Needs Rust ([rustup](https://rustup.rs)) and, on Linux, `libwebkit2gtk-4.1-dev librsvg2-dev libayatana-appindicator3-dev libxdo-dev`.

```sh
npm run desktop:dev     # app window with hot reload (starts Vite)
npm run desktop:build   # installers in src-tauri/target/release/bundle
cd src-tauri && cargo test
```

Layout: `src-tauri/src/lib.rs` (tray, window, single instance, plugins), `src-tauri/src/db.rs` (the SQLite file, exposed to the web side as `db_query` and `db_batch`), `src/platform/` (desktop detection, shortcut, notifications, database driver). The web code checks `isDesktop` from `src/platform/desktop.ts`; in a browser none of the desktop code runs.
