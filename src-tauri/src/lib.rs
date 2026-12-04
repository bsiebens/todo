//! Desktop shell for ToDo. The whole app is the same web build as the PWA; this
//! side only adds what a browser can't: a tray icon, closing to the tray, one
//! running copy, a global hotkey and native notifications (the last two are
//! driven from the web side through their plugins).

mod db;

use std::sync::atomic::{AtomicBool, Ordering};

use serde::Deserialize;
use tauri::{
    menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};

/// Whether the window's close button hides to the tray (true) or quits.
struct CloseToTray(AtomicBool);

const MAIN: &str = "main";

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

const QUICK: &str = "quick";

/// The quick-entry panel's size. On Linux the page draws its own shadow, so the
/// window has room around the panel for it.
#[cfg(not(target_os = "linux"))]
const QUICK_SIZE: (f64, f64) = (640.0, 116.0);
#[cfg(target_os = "linux")]
const QUICK_SIZE: (f64, f64) = (680.0, 156.0);

/// The native backdrop behind the quick-entry panel: the frosted popover material
/// with rounded corners on macOS, Mica on Windows 11 (Windows 10 ignores it and
/// the page's own background shows). `dark` picks Mica's shade to match the app's
/// theme rather than the system's. Linux has no backdrop; the page draws one.
#[cfg(any(target_os = "macos", target_os = "windows"))]
fn quick_effects(dark: Option<bool>) -> tauri::utils::config::WindowEffectsConfig {
    use tauri::window::{Effect, EffectState, EffectsBuilder};
    #[cfg(target_os = "macos")]
    let _ = dark;
    #[cfg(target_os = "macos")]
    let effect = Effect::Popover;
    #[cfg(target_os = "windows")]
    let effect = match dark {
        Some(true) => Effect::MicaDark,
        Some(false) => Effect::MicaLight,
        None => Effect::Mica,
    };
    EffectsBuilder::new().effect(effect).state(EffectState::Active).radius(12.0).build()
}

/// Opens the small quick-entry window: one line, centred and on top of other apps.
/// It is made on first use and hidden, not closed, afterwards so the next open is
/// instant. The task itself is saved by the main window, which owns the data.
fn show_quick(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(QUICK) {
        // Back to one line (it may have been put away with suggestions showing).
        let _ = w.set_size(tauri::LogicalSize::new(QUICK_SIZE.0, QUICK_SIZE.1));
        let _ = w.center();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit_to(QUICK, "quick-open", ());
        return;
    }
    // Only one first open at a time (a double press of the shortcut).
    if QUICK_BUILDING.swap(true, Ordering::SeqCst) {
        return;
    }
    // Windows: making a webview window from a menu, single-instance or command handler
    // freezes WebView2 (a blank square that takes no input), so build it on its own thread.
    let app = app.clone();
    std::thread::spawn(move || {
        build_quick(&app);
        QUICK_BUILDING.store(false, Ordering::SeqCst);
    });
}

static QUICK_BUILDING: AtomicBool = AtomicBool::new(false);

fn build_quick(app: &AppHandle) {
    let builder = WebviewWindowBuilder::new(app, QUICK, WebviewUrl::App("index.html#quick".into()))
        .title("New task")
        .inner_size(QUICK_SIZE.0, QUICK_SIZE.1)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        // A floating panel: no title bar, see-through so the corners can be round,
        // and a native shadow (on Windows 11 this also gives the rounded corners).
        .decorations(false)
        .transparent(true)
        .shadow(true)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .center()
        .focused(true)
        // Same origin as the main window, so both share settings such as the theme.
        .use_https_scheme(true);
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    let builder = builder.effects(quick_effects(None));
    if let Err(e) = builder.build() {
        eprintln!("quick entry window failed to open: {e}");
        show_main(app);
    }
}

/// The quick-entry window follows the app's light/dark choice, which can differ
/// from the system's: the native backdrop and the window's appearance switch with it.
#[tauri::command]
async fn quick_window_theme(app: AppHandle, dark: bool) {
    if let Some(w) = app.get_webview_window(QUICK) {
        let _ = w.set_theme(Some(if dark { tauri::Theme::Dark } else { tauri::Theme::Light }));
        #[cfg(target_os = "windows")]
        let _ = w.set_effects(quick_effects(Some(dark)));
    }
}

/// The quick-entry window grows by `extra` points while suggestions show under the
/// field, and back again after. The top edge stays where it is.
#[tauri::command]
async fn quick_window_extra(app: AppHandle, extra: f64) {
    if let Some(w) = app.get_webview_window(QUICK) {
        let extra = extra.clamp(0.0, 400.0);
        let pos = w.outer_position().ok();
        let _ = w.set_size(tauri::LogicalSize::new(QUICK_SIZE.0, QUICK_SIZE.1 + extra));
        if let Some(pos) = pos {
            let _ = w.set_position(pos);
        }
    }
}

#[tauri::command]
fn set_close_to_tray(state: tauri::State<'_, CloseToTray>, enabled: bool) {
    state.0.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn show_window(app: AppHandle) {
    show_main(&app);
}

#[tauri::command]
async fn show_quick_entry(app: AppHandle) {
    show_quick(&app);
}

/// Called by the quick-entry page once it has loaded and can talk to the app. Only
/// the Windows smoke test in CI listens: with TODO_SMOKE_FILE set it notes the
/// moment in that file, which proves the window didn't freeze on creation.
#[tauri::command]
fn quick_ready() {
    if let Some(path) = std::env::var_os("TODO_SMOKE_FILE") {
        let _ = std::fs::write(path, "quick-entry ready\n");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menu_titles_are_short_and_on_one_line() {
        assert_eq!(menu_title("  Call\n accountant  "), "Call accountant");
        assert_eq!(menu_title(""), "Untitled");
        let long = "a".repeat(60);
        let t = menu_title(&long);
        assert_eq!(t.chars().count(), 48);
        assert!(t.ends_with('…'));
    }

    #[test]
    fn tray_state_reads_the_main_windows_message() {
        let s: TrayState = serde_json::from_str(
            r#"{"signedIn":true,"tasks":[{"id":"a","title":"Write report","inProgress":true}],"more":2,"contextMode":"auto","context":"office"}"#,
        )
        .unwrap();
        assert!(s.signed_in);
        assert_eq!(s.tasks[0], TrayTask { id: "a".into(), title: "Write report".into(), in_progress: true });
        assert_eq!(context_label(&s), "Where you are: Office (automatic)");
        // Missing fields (signed out) fall back to an empty menu state.
        assert_eq!(serde_json::from_str::<TrayState>("{}").unwrap(), TrayState::default());
    }
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

const TRAY: &str = "main";

/// What the tray menu shows, sent by the main window whenever it changes. Nothing
/// about tasks is sent until this computer is signed in, so the menu shows no titles before.
#[derive(Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
struct TrayState {
    signed_in: bool,
    /// Today's Focus list, in order (in progress first).
    tasks: Vec<TrayTask>,
    /// How many more are on today's list than shown.
    more: u32,
    /// "auto", "home" or "office".
    context_mode: String,
    /// Where you are now: "home" or "office".
    context: String,
}

#[derive(Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
struct TrayTask {
    id: String,
    title: String,
    in_progress: bool,
}

/// Most tasks the menu lists; the rest are behind "N more…".
const TRAY_TASKS: usize = 8;

/// A task title short enough for a menu line.
fn menu_title(title: &str) -> String {
    let t = title.split_whitespace().collect::<Vec<_>>().join(" ");
    let t = if t.is_empty() { "Untitled".to_string() } else { t };
    if t.chars().count() > 48 {
        format!("{}…", t.chars().take(47).collect::<String>().trim_end())
    } else {
        t
    }
}

fn context_label(state: &TrayState) -> String {
    let here = if state.context == "office" { "Office" } else { "Home" };
    if state.context_mode == "auto" {
        format!("Where you are: {here} (automatic)")
    } else {
        format!("Where you are: {here}")
    }
}

/// The tray / menu bar menu: open and add, today's Focus list (a click opens the task),
/// where you are (home or office), sync, settings and quit.
fn tray_menu<R: Runtime>(app: &AppHandle<R>, state: &TrayState) -> tauri::Result<Menu<R>> {
    let mut items: Vec<Box<dyn IsMenuItem<R>>> = vec![
        Box::new(MenuItem::with_id(app, "show", "Open ToDo", true, None::<&str>)?),
        Box::new(MenuItem::with_id(app, "quick-add", "New task…", true, None::<&str>)?),
        Box::new(PredefinedMenuItem::separator(app)?),
    ];
    if state.signed_in {
        let today = if state.tasks.is_empty() { "Today: nothing picked yet".to_string() } else { "Today".to_string() };
        items.push(Box::new(MenuItem::with_id(app, "today", today, false, None::<&str>)?));
        for t in state.tasks.iter().take(TRAY_TASKS) {
            let mark = if t.in_progress { "▶ " } else { "    " };
            items.push(Box::new(MenuItem::with_id(app, format!("task:{}", t.id), format!("{mark}{}", menu_title(&t.title)), true, None::<&str>)?));
        }
        let hidden = state.more as usize + state.tasks.len().saturating_sub(TRAY_TASKS);
        if hidden > 0 {
            items.push(Box::new(MenuItem::with_id(app, "focus", format!("    {hidden} more…"), true, None::<&str>)?));
        } else if state.tasks.is_empty() {
            items.push(Box::new(MenuItem::with_id(app, "plan", "Plan today…", true, None::<&str>)?));
        }
        items.push(Box::new(PredefinedMenuItem::separator(app)?));
        let mode = state.context_mode.as_str();
        let auto = CheckMenuItem::with_id(app, "ctx:auto", "Automatic (office hours)", true, mode == "auto", None::<&str>)?;
        let home = CheckMenuItem::with_id(app, "ctx:home", "Home", true, mode == "home", None::<&str>)?;
        let office = CheckMenuItem::with_id(app, "ctx:office", "Office", true, mode == "office", None::<&str>)?;
        items.push(Box::new(Submenu::with_items(app, context_label(state), true, &[&auto, &home, &office])?));
        items.push(Box::new(MenuItem::with_id(app, "sync", "Sync now", true, None::<&str>)?));
        items.push(Box::new(MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?));
        items.push(Box::new(PredefinedMenuItem::separator(app)?));
    }
    items.push(Box::new(MenuItem::with_id(app, "quit", "Quit ToDo", true, None::<&str>)?));
    let refs: Vec<&dyn IsMenuItem<R>> = items.iter().map(|i| i.as_ref()).collect();
    Menu::with_items(app, &refs)
}

/// The last state the menu was built from, so an unchanged list doesn't rebuild it.
struct TrayMenuState(std::sync::Mutex<TrayState>);

/// The main window sends today's list and where you are; the tray menu is rebuilt from it.
#[tauri::command]
async fn set_tray_state(app: AppHandle, state: TrayState) -> Result<(), String> {
    {
        let last = app.state::<TrayMenuState>();
        let mut last = last.0.lock().map_err(|e| e.to_string())?;
        if *last == state {
            return Ok(());
        }
        *last = state.clone();
    }
    let menu = tray_menu(&app, &state).map_err(|e| e.to_string())?;
    if let Some(tray) = app.tray_by_id(TRAY) {
        tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// A tray menu choice that the main window carries out (it owns the data and the views).
fn tray_action(app: &AppHandle, id: &str) {
    match id {
        "show" => show_main(app),
        "quick-add" => show_quick(app),
        "quit" => app.exit(0),
        _ => {
            let action = if let Some(task) = id.strip_prefix("task:") {
                serde_json::json!({ "kind": "task", "id": task })
            } else if let Some(mode) = id.strip_prefix("ctx:") {
                serde_json::json!({ "kind": "context", "mode": mode })
            } else if matches!(id, "focus" | "plan" | "sync" | "settings") {
                serde_json::json!({ "kind": id })
            } else {
                return;
            };
            // Sync and where-you-are changes happen in the background; the rest show the window.
            if !matches!(id, "sync") && !id.starts_with("ctx:") {
                show_main(app);
            }
            let _ = app.emit_to(MAIN, "tray-action", action);
        }
    }
}

pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        // A second launch focuses the running copy: the local database can only be open once.
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
                if args.iter().any(|a| a == "--quick-add") {
                    show_quick(app);
                } else {
                    show_main(app);
                }
            }))
            .plugin(tauri_plugin_global_shortcut::Builder::new().build())
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec!["--hidden"]),
            ));
    }

    builder
        .plugin(
            // Remember size and position, but not visibility: the window starts hidden and setup decides.
            // The quick-entry window always opens centred.
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(tauri_plugin_window_state::StateFlags::all() & !tauri_plugin_window_state::StateFlags::VISIBLE)
                .with_denylist(&[QUICK])
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .manage(CloseToTray(AtomicBool::new(true)))
        .manage(TrayMenuState(std::sync::Mutex::new(TrayState::default())))
        .invoke_handler(tauri::generate_handler![set_tray_state, set_close_to_tray, show_window, show_quick_entry, quick_window_theme, quick_window_extra, quick_ready, quit, db::db_query, db::db_batch])
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(db::Db::open(&dir.join("todo.sqlite3"))?);

            // Until the main window sends today's list (once signed in): open, add, quit.
            let menu = tray_menu(app.handle(), &TrayState::default())?;

            // Clicking the icon opens the menu, like other menu bar and tray apps. On
            // Windows a double-click opens the window.
            let mut tray = TrayIconBuilder::with_id(TRAY)
                .tooltip("ToDo")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, event| tray_action(app, event.id.as_ref()))
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } = event {
                        show_main(tray.app_handle());
                    }
                });
            // macOS: a black-and-clear template image, which the menu bar tints to match
            // its light or dark look like other Mac menu bar icons. Elsewhere: the app icon.
            #[cfg(target_os = "macos")]
            {
                tray = tray
                    .icon(tauri::image::Image::from_bytes(include_bytes!("../icons/tray-template.png"))?)
                    .icon_as_template(true);
            }
            #[cfg(not(target_os = "macos"))]
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            // Started at login: stay in the tray until asked for.
            let hidden = std::env::args().any(|a| a == "--hidden");
            if !hidden {
                show_main(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == QUICK {
                    // Alt+F4 and the like: keep the window for next time.
                    api.prevent_close();
                    let _ = window.hide();
                } else if window.label() == MAIN {
                    if window.state::<CloseToTray>().0.load(Ordering::Relaxed) {
                        api.prevent_close();
                        let _ = window.hide();
                    } else {
                        // Closing the main window quits, also when the hidden quick-entry window exists.
                        window.app_handle().exit(0);
                    }
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building the ToDo desktop app")
        .run(|app, event| {
            // macOS: clicking the Dock icon brings the hidden window back.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                show_main(app);
            }
            let _ = (app, &event);
        });
}
