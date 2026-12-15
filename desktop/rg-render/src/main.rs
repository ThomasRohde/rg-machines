#![windows_subsystem = "windows"]
mod audio;
mod audio_panel;
mod audition;
mod engine;
mod home;
mod inspector;
mod jobs;
mod media;
mod model;
mod panels;
mod player;
mod process;
mod storage;
mod style;
#[cfg(test)]
mod tests;
mod update_panel;
mod updates;
mod viewer;
mod workspace;
use model::*;
use panels::Pane;
use storage::Store;

use engine::{Cancel, Engine, Film};
use gpui_kit::component::menu::{DropdownMenu, PopupMenuItem};
use gpui_kit::{
    component::{
        Icon, Sizable, TitleBar,
        button::{Button, ButtonVariants},
    },
    prelude::*,
    *,
};
use std::path::PathBuf;
use style::*;

struct Studio {
    engine: Engine,
    focus: FocusHandle,
    mark: Picture,
    hero: Picture,
    opening: Option<Cancel>,
    source: PathBuf,
    film: Option<Film>,
    error: Option<String>,
    store: Store,
    state: State,
    settings: Settings,
    fields: inspector::Fields,
    frame: u32,
    range: Option<(u32, u32)>,
    run: Option<jobs::Run>,
    thumbs: std::collections::BTreeMap<u32, Picture>,
    live: Option<Picture>,
    live_index: u32,
    gpu: String,
    device_info: String,
    closing: bool,
    system: panels::System,
    updater: update_panel::Updater,
    view: viewer::Viewport,
    player: player::Player,
    sound: audio::Session,
    serial: u64,
}

impl Studio {
    fn new(
        store: Store,
        state: State,
        input: Option<PathBuf>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let focus = cx.focus_handle();
        focus.focus(window, cx);
        window.set_window_title("RG Render");
        let mut app = Self {
            engine: Engine::locate(),
            focus,
            mark: picture(include_bytes!(concat!(env!("OUT_DIR"), "/mark.png"))).unwrap(),
            hero: picture(include_bytes!("../assets/bell.jpg")).unwrap(),
            opening: None,
            source: PathBuf::new(),
            film: None,
            error: None,
            serial: 0,
            settings: state.defaults.clone(),
            state,
            store,
            fields: inspector::Fields::new(window, cx),
            frame: 0,
            range: None,
            run: None,
            thumbs: Default::default(),
            live: None,
            live_index: 0,
            gpu: String::new(),
            device_info: String::new(),
            closing: false,
            system: Default::default(),
            updater: update_panel::Updater::new(),
            view: Default::default(),
            player: Default::default(),
            sound: Default::default(),
        };
        app.start_updates(window, cx);
        let weak = cx.weak_entity();
        window.on_window_should_close(cx, move |w, cx| {
            weak.update(cx, |studio, cx| studio.guard_close(w, cx))
                .unwrap_or(true)
        });
        if let Some(path) = input {
            app.open(path, window, cx);
        }
        cx.spawn_in(window, async move |this, cx| {
            cx.background_executor()
                .timer(std::time::Duration::from_secs(2))
                .await;
            let _ = this.update_in(cx, |s, w, cx| {
                if s.gpu.is_empty()
                    && s.system.diagnosis.is_none()
                    && !s.film.as_ref().is_some_and(|f| f.audio_only)
                {
                    s.diagnose(w, cx)
                }
            });
        })
        .detach();
        app
    }
    fn choose(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let ask = cx.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: false,
            prompt: Some("Open RG Film or recording".into()),
        });
        cx.spawn_in(window, async move |this, cx| {
            if let Ok(Ok(Some(paths))) = ask.await
                && let Some(path) = paths.into_iter().next()
            {
                let _ = this.update_in(cx, |studio, w, cx| studio.open(path, w, cx));
            }
        })
        .detach();
    }
    fn open(&mut self, path: PathBuf, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(previous) = self.opening.take() {
            previous.stop()
        }
        self.error = None;
        self.serial += 1;
        let serial = self.serial;
        let engine = self.engine.clone();
        let cancel = Cancel::default();
        self.opening = Some(cancel.clone());
        self.focus.focus(window, cx);
        let (tx, rx) = async_channel::bounded(1);
        std::thread::spawn(move || {
            let result = engine.inspect(&path, cancel);
            let _ = tx.send_blocking((path, result));
        });
        cx.spawn_in(window, async move |this, cx| {
            if let Ok((path, res)) = rx.recv().await {
                let _ = this.update_in(cx, |studio, w, cx| {
                    if serial != studio.serial {
                        return;
                    }
                    studio.opening = None;
                    match res {
                        Err(e) => studio.error = Some(engine::open_error(&path, &format!("{e:#}"))),
                        Ok(film) => {
                            w.set_window_title(&format!("{} — RG Render", film.name));
                            studio.state.recent.retain(|p| p != &path);
                            studio.state.recent.insert(0, path.clone());
                            studio.state.recent.truncate(8);
                            studio.source = path;
                            studio.film = Some(film);
                            studio.load_board(true, w, cx);
                            if let Some(preview) = studio.result_for(Kind::Preview) {
                                studio.load_result(&preview.id.clone(), false, w, cx);
                            }
                        }
                    }
                    cx.notify()
                });
            }
        })
        .detach();
        cx.notify();
    }
    fn shortcut(&mut self, event: &KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        let k = &event.keystroke;
        if k.modifiers.control && k.key == "o" {
            self.choose(window, cx);
            cx.stop_propagation();
            return;
        }
        if self.fields.editing(window, cx) {
            if k.key == "escape" || k.key == "enter" {
                self.focus.focus(window, cx);
            }
            return;
        }
        if k.key == "escape" {
            if self.error.is_some() {
                self.error = None
            } else if window.is_fullscreen() {
                self.full(window, cx)
            } else {
                self.view.focus = false;
            }
            cx.notify();
            return;
        }
        let Some(film) = &self.film else { return };
        match k.key.as_str() {
            "space" if !event.is_held => self.play(window, cx),
            "left" => self.step(-1, window, cx),
            "right" => self.step(1, window, cx),
            "home" => self.seek(0., window, cx),
            "end" => self.seek(
                (film.count(self.settings.fps) - 1) as f64 / self.settings.fps as f64,
                window,
                cx,
            ),
            "m" => self.toggle_mute(window, cx),
            "f" => self.zoom(1.),
            "=" | "+" => self.zoom(self.view.zoom * 1.3),
            "-" => self.zoom(self.view.zoom / 1.3),
            "f11" => self.full(window, cx),
            "tab" if !window.is_fullscreen() => self.view.focus = !self.view.focus,
            _ => return,
        }
        cx.stop_propagation();
        cx.notify()
    }
}
impl Render for Studio {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let bar = TitleBar::new().bg(rgb(BASE)).child(
            row()
                .gap_2()
                .child(img(self.mark.clone()).size(px(19.)))
                .child(title("RG Render"))
                .when_some(self.film.as_ref(), |el, f| {
                    el.child(text(" / ", 12., MUTED))
                        .child(text(f.name.clone(), 13., SOFT).truncate())
                }),
        );
        col()
            .size_full()
            .bg(rgb(BASE))
            .text_color(rgb(LIGHT))
            .text_size(px(13.))
            .font_family("Segoe UI")
            .track_focus(&self.focus)
            .on_drop(cx.listener(|s, paths: &ExternalPaths, w, cx| {
                if let [path] = paths.paths() {
                    s.open(path.clone(), w, cx)
                } else {
                    s.error = Some("Drop one film or recording at a time.".into());
                    cx.notify()
                }
            }))
            .on_key_down(cx.listener(Self::shortcut))
            .on_mouse_move(cx.listener(Self::drag))
            .on_mouse_up(MouseButton::Left, cx.listener(|s, _, _, _| s.release()))
            .on_mouse_up_out(MouseButton::Left, cx.listener(|s, _, _, _| s.release()))
            .when(!window.is_fullscreen(), |el| el.child(bar))
            .when(self.film.is_none(), |el| {
                el.child(
                    row()
                        .bg(rgb(PANEL))
                        .h(px(41.))
                        .flex_shrink_0()
                        .px_3()
                        .gap_1()
                        .child(
                            Button::new("examples")
                                .small()
                                .ghost()
                                .icon(Icon::new(I::Clapperboard))
                                .label("Examples")
                                .child(Icon::new(I::ChevronDown).xsmall())
                                .dropdown_menu({
                                    let weak = cx.weak_entity();
                                    move |mut menu, _, _| {
                                        for name in ["Breakfast Bell", "Across the Room"] {
                                            let weak = weak.clone();
                                            menu = menu.item(PopupMenuItem::new(name).on_click(
                                                move |_, w, cx| {
                                                    let _ = weak.update(cx, |studio, cx| {
                                                        studio.open(
                                                            studio.engine.example(name),
                                                            w,
                                                            cx,
                                                        )
                                                    });
                                                },
                                            ));
                                        }
                                        menu
                                    }
                                }),
                        )
                        .child(gap())
                        .when_some(self.update_button(cx), |el, b| el.child(b))
                        .child(self.queue_button(cx))
                        .child(
                            tool("settings-home", I::Settings, "Settings").on_click(
                                cx.listener(|s, _, w, cx| s.panel(Pane::Settings, w, cx)),
                            ),
                        ),
                )
            })
            .when_some(self.error.clone(), |el, msg| {
                el.child(
                    row()
                        .px_4()
                        .py_2()
                        .bg(rgb(0x482d29))
                        .gap_3()
                        .child(ic(I::CircleAlert, 17., RED))
                        .child(
                            text(msg, 13., LIGHT)
                                .flex_1()
                                .max_h(px(115.))
                                .overflow_hidden(),
                        )
                        .child(tool("dismiss", I::X, "Dismiss").on_click(cx.listener(
                            |s, _, _, cx| {
                                s.error = None;
                                cx.notify()
                            },
                        ))),
                )
            })
            .child(if let Some(film) = &self.film {
                self.workspace(film, window, cx)
            } else {
                self.home(window, cx)
            })
            .when(!self.view.focus || self.run.is_some(), |el| {
                el.child(line()).child(self.status(window, cx))
            })
    }
}
impl Drop for Studio {
    fn drop(&mut self) {
        self.sound.reset();
        self.player.pause();
        if let Some(run) = &self.run {
            run.token.stop();
        }
        if let Some(check) = &self.system.checking {
            check.stop();
        }
        if let Some(open) = &self.opening {
            open.stop();
        }
    }
}
fn main() {
    let (store, state) = match Store::acquire(Store::location()) {
        Ok(value) => value,
        Err(e) => {
            let text: Vec<u16> = format!("{e:#}").encode_utf16().chain([0]).collect();
            let caption: Vec<u16> = "RG Render".encode_utf16().chain([0]).collect();
            unsafe {
                windows_sys::Win32::UI::WindowsAndMessaging::MessageBoxW(
                    std::ptr::null_mut(),
                    text.as_ptr(),
                    caption.as_ptr(),
                    0x30,
                );
            }
            return;
        }
    };
    gpui_kit::application()
        .with_assets(gpui_kit::assets::AllAssets)
        .run(move |cx| {
            gpui_kit::init(cx);
            theme(cx);
            let screen = cx
                .primary_display()
                .map(|d| d.bounds().size)
                .unwrap_or(size(px(1400.), px(900.)));
            let bounds = Bounds::centered(
                None,
                size(
                    px(1360.).min(screen.width * 0.92),
                    px(860.).min(screen.height * 0.89),
                ),
                cx,
            );
            let options = WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                window_min_size: Some(size(px(820.), px(560.))),
                ..TitleBar::window_options()
            };
            cx.on_window_closed(|cx, _| {
                if cx.windows().is_empty() {
                    cx.quit()
                }
            })
            .detach();
            gpui_kit::open_window(options, cx, |window, cx| {
                cx.new(|cx| {
                    Studio::new(
                        store,
                        state,
                        std::env::args_os().nth(1).map(PathBuf::from),
                        window,
                        cx,
                    )
                })
            })
            .expect("Open RG Render");
            cx.activate(true);
        });
}
