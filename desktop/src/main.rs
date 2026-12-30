#![cfg_attr(windows, windows_subsystem = "windows")]
use gpui::{prelude::*, *};
use gpui_component::Root;
mod audio;
mod design;
mod net;
mod ui;
#[cfg(windows)]
const LOGO: &[u8] = include_bytes!("../../public/pico192.png");
#[cfg(target_os = "macos")]
actions!(picochat, [Quit, Close]);
pub static UNREAD: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
fn main() {
    gpui_platform::application()
        .with_assets(gpui_kit_assets::AllAssets)
        .run(|cx| {
            gpui_component::init(cx);
            #[cfg(target_os = "macos")]
            {
                cx.bind_keys([
                    KeyBinding::new("cmd-q", Quit, None),
                    KeyBinding::new("cmd-w", Close, None),
                ]);
                cx.on_action(|_: &Quit, c| c.quit())
                    .on_action(|_: &Close, c| c.quit());
                cx.set_menus([Menu::new("PicoChat").items([
                    MenuItem::action("关闭窗口", Close),
                    MenuItem::action("退出 PicoChat", Quit),
                ])]);
            }
            cx.on_window_closed(|cx, _| {
                if cx.windows().is_empty() {
                    cx.quit()
                }
            })
            .detach();
            let opts = WindowOptions {
                titlebar: Some(TitlebarOptions {
                    title: Some("PicoChat".into()),
                    ..Default::default()
                }),
                window_min_size: Some(size(px(800.), px(560.))),
                window_bounds: Some(WindowBounds::Windowed(Bounds::centered(
                    None,
                    size(px(1180.), px(780.)),
                    cx,
                ))),
                ..Default::default()
            };
            cx.open_window(opts, |w, cx| {
                #[cfg(windows)]
                tray(w, cx);
                let view = cx.new(|cx| ui::Pico::new(w, cx));
                cx.new(|cx| Root::new(view, w, cx))
            })
            .detach_and_log_err(cx);
            cx.activate(true);
        });
}
#[cfg(windows)]
fn tray(w: &mut Window, cx: &mut App) {
    use tray_icon::{
        TrayIconBuilder, TrayIconEvent,
        menu::{Menu, MenuEvent, MenuItem},
    };
    let menu = Menu::new();
    let open = MenuItem::new("打开 PicoChat", true, None);
    let quit = MenuItem::new("退出", true, None);
    if menu.append_items(&[&open, &quit]).is_err() {
        return;
    }
    let rgba = image::load_from_memory(LOGO)
        .unwrap()
        .thumbnail(32, 32)
        .to_rgba8();
    let icon = tray_icon::Icon::from_rgba(rgba.into_raw(), 32, 32).unwrap();
    let Ok(tray) = TrayIconBuilder::new()
        .with_tooltip("PicoChat")
        .with_menu(Box::new(menu))
        .with_icon(icon)
        .build()
    else {
        return;
    };
    w.on_window_should_close(cx, |w, _| {
        w.minimize_window();
        false
    });
    let handle = w.window_handle();
    cx.spawn(async move |cx| {
        let mut last = usize::MAX;
        loop {
            cx.background_executor()
                .timer(std::time::Duration::from_millis(160))
                .await;
            let unread = UNREAD.load(std::sync::atomic::Ordering::Relaxed);
            if last != unread {
                last = unread;
                let _ = tray.set_tooltip(Some(format!("PicoChat · {unread} 条未读")));
            }
            let mut restore = matches!(
                TrayIconEvent::receiver().try_recv(),
                Ok(TrayIconEvent::DoubleClick { .. })
            );
            if let Ok(event) = MenuEvent::receiver().try_recv() {
                if &event.id == quit.id() {
                    cx.update(|cx| cx.quit());
                    break;
                }
                restore |= &event.id == open.id();
            }
            if restore {
                let _ = handle.update(cx, |_, w, _| w.activate_window());
            }
        }
    })
    .detach();
}
