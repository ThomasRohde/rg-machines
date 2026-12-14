use super::*;
use crate::{
    storage,
    workspace::{field, group, select},
};
use gpui_kit::component::{
    Disableable,
    input::{Input, InputEvent, InputState},
    menu::{DropdownMenu, PopupMenuItem},
    scroll::ScrollableElement,
    switch::Switch,
};
use std::rc::Rc;

pub struct Fields {
    pub name: Entity<InputState>,
    pub first: Entity<InputState>,
    pub last: Entity<InputState>,
    pub advanced: bool,
    pub in_use: Option<String>,
    pub free: Option<u64>,
}
impl Fields {
    pub fn new(w: &mut Window, cx: &mut Context<Studio>) -> Self {
        let mut input = |placeholder: &'static str| {
            let field = cx.new(|cx| InputState::new(w, cx).placeholder(placeholder));
            cx.subscribe(&field, |_, _, event: &InputEvent, cx| {
                if matches!(event, InputEvent::Change) {
                    cx.notify()
                }
            })
            .detach();
            field
        };
        Self {
            name: input("File name"),
            first: input("In"),
            last: input("Out"),
            advanced: false,
            in_use: None,
            free: None,
        }
    }
    pub fn editing(&self, w: &Window, cx: &App) -> bool {
        [&self.name, &self.first, &self.last]
            .iter()
            .any(|e| e.read(cx).focus_handle(cx).is_focused(w))
    }
    pub fn set(entity: &Entity<InputState>, value: String, w: &mut Window, cx: &mut App) {
        entity.update(cx, |field, cx| field.set_value(value, w, cx))
    }
}
pub fn menu(
    id: &'static str,
    label: impl Into<SharedString>,
    values: Vec<String>,
    checked: usize,
    cx: &Context<Studio>,
    apply: impl Fn(&mut Studio, usize, &mut Window, &mut Context<Studio>) + 'static,
) -> impl IntoElement {
    let studio = cx.weak_entity();
    let apply = Rc::new(apply);
    Button::new(id)
        .small()
        .secondary()
        .label(label)
        .child(Icon::new(I::ChevronDown).xsmall())
        .dropdown_menu(move |mut menu, _, _| {
            for (i, value) in values.iter().enumerate() {
                let weak = studio.clone();
                let apply = apply.clone();
                menu = menu.item(
                    PopupMenuItem::new(value.clone())
                        .checked(checked == i)
                        .on_click(move |_, w, cx| {
                            let _ = weak.update(cx, |s, cx| {
                                apply(s, i, w, cx);
                                cx.notify()
                            });
                        }),
                );
            }
            menu
        })
}
pub fn setting(label: &str, control: impl IntoElement) -> Div {
    row()
        .justify_between()
        .gap_1()
        .min_h(px(29.))
        .child(text(label.to_owned(), 13., SOFT))
        .child(control)
}
pub fn quality(id: &'static str, s: &Settings, defaults: bool, cx: &Context<Studio>) -> Div {
    group().children(
        [
            (Quality::Production, "Production"),
            (Quality::Cinematic, "Cinematic"),
        ]
        .into_iter()
        .map(|(q, label)| {
            select(
                if defaults {
                    if q == Quality::Production {
                        id
                    } else {
                        "default-cinema"
                    }
                } else {
                    label
                },
                label,
                s.quality == q,
            )
            .on_click(cx.listener(move |studio, _, w, cx| {
                if defaults {
                    studio.state.defaults.quality = q;
                    studio.save();
                    w.refresh()
                } else {
                    studio.settings.quality = q
                }
                cx.notify()
            }))
        }),
    )
}
pub fn resolution(s: &Settings, defaults: bool, cx: &Context<Studio>) -> Div {
    group().children(
        [
            (960, "Quick", "default-quick"),
            (1920, "1080p", "default-hd"),
            (3840, "4K UHD", "default-uhd"),
        ]
        .into_iter()
        .map(|(width, label, id)| {
            select(if defaults { id } else { label }, label, s.width == width)
                .tooltip(match width {
                    960 => "960 × 540",
                    1920 => "1920 × 1080",
                    _ => "3840 × 2160",
                })
                .on_click(cx.listener(move |studio, _, w, cx| {
                    if defaults {
                        studio.state.defaults.width = width;
                        studio.save();
                        w.refresh()
                    } else {
                        studio.settings.width = width
                    }
                    cx.notify()
                }))
        }),
    )
}
pub fn retention(s: &Settings, defaults: bool, cx: &Context<Studio>) -> Div {
    let options = [Retain::Movie, Retain::Master, Retain::All];
    let choice = match s.retain {
        Retain::Movie => "MP4",
        Retain::Master => "MP4 + MOV",
        Retain::All => "All files",
    };
    setting(
        "Keep",
        menu(
            if defaults { "default-keep" } else { "keep" },
            choice,
            options.iter().map(|r| r.label().to_string()).collect(),
            s.retain as usize,
            cx,
            move |studio, i, w, _| {
                if defaults {
                    studio.state.defaults.retain = options[i];
                    studio.save();
                    w.refresh()
                } else {
                    studio.settings.retain = options[i]
                }
            },
        ),
    )
}
pub fn folder(studio: &Studio, id: &'static str, cx: &Context<Studio>) -> Div {
    let path = studio.state.destination.to_string_lossy();
    let end = studio
        .state
        .destination
        .file_name()
        .unwrap_or_default()
        .to_string_lossy();
    row()
        .gap_1()
        .child(ic(I::Folder, 16., SOFT))
        .child(
            text(
                if end.is_empty() {
                    path.to_string()
                } else {
                    end.to_string()
                },
                13.,
                LIGHT,
            )
            .truncate()
            .ml_1()
            .flex_1(),
        )
        .child(
            Button::new(id)
                .small()
                .ghost()
                .label("Change")
                .tooltip(path.to_string())
                .on_click(cx.listener(|s, _, w, cx| s.choose_folder(w, cx))),
        )
}
impl Studio {
    pub fn choose_folder(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        let ask = cx.prompt_for_paths(PathPromptOptions {
            files: false,
            directories: true,
            multiple: false,
            prompt: Some("Choose output folder".into()),
        });
        cx.spawn_in(w, async move |this, cx| {
            if let Ok(Ok(Some(dirs))) = ask.await
                && let Some(dir) = dirs.first()
            {
                let _ = this.update_in(cx, |s, w, cx| {
                    s.state.destination = dir.clone();
                    s.fields.free = storage::available(dir);
                    if let Some(film) = &s.film {
                        s.reset_name(film.name.clone(), w, cx)
                    }
                    s.save();
                    w.refresh();
                    cx.notify()
                });
            }
        })
        .detach();
    }
    pub fn reset_name(&mut self, name: String, w: &mut Window, cx: &mut Context<Self>) {
        self.fields.in_use = None;
        Fields::set(&self.fields.name, self.state.next_name(&name), w, cx);
    }
    pub fn set_range(
        &mut self,
        bounds: Option<(u32, u32)>,
        w: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.range = bounds;
        if let Some((a, b)) = bounds {
            Fields::set(&self.fields.first, a.to_string(), w, cx);
            Fields::set(&self.fields.last, b.to_string(), w, cx);
        }
        cx.notify();
    }
    pub fn selected_range(&self, film: &Film, cx: &App) -> Option<(u32, u32)> {
        let max = film.count(self.settings.fps) - 1;
        if self.range.is_none() {
            return Some((0, max));
        }
        let a = self
            .fields
            .first
            .read(cx)
            .value()
            .trim()
            .parse::<u32>()
            .ok()?;
        let b = self
            .fields
            .last
            .read(cx)
            .value()
            .trim()
            .parse::<u32>()
            .ok()?;
        (a <= b && b <= max).then_some((a, b))
    }
    pub fn inspector(&self, film: &Film, cx: &Context<Self>) -> Div {
        let s = &self.settings;
        let frames = film.count(s.fps);
        let range = self.selected_range(film, cx);
        let total = range.map_or(0, |(a, b)| b - a + 1);
        let (temp, output) = s.size(total, false);
        let insufficient = self
            .fields
            .free
            .is_some_and(|free| free < temp + output + 256 * 1024 * 1024);
        let rush = self.run.is_some();
        let rates = [24, 25, 30, 48, 50, 60];
        let rate_menu = menu(
            "fps",
            format!("{} fps", s.fps),
            rates.iter().map(|v| format!("{v} fps")).collect(),
            rates.iter().position(|v| *v == s.fps).unwrap_or_default(),
            cx,
            move |studio, i, w, cx| {
                let seconds = studio.seconds();
                studio.settings.fps = rates[i];
                let count = studio.film.as_ref().unwrap().count(rates[i]);
                studio.frame = ((seconds * rates[i] as f64).round() as u32).min(count - 1);
                studio.set_range(None, w, cx)
            },
        );
        let file = self.fields.name.read(cx).value();
        let name = file.trim();
        let conflict = !safe_file(name)
            || self.state.reserved(&self.state.destination.join(name))
            || self.fields.in_use.as_deref() == Some(name);
        let advanced = self.fields.advanced;
        let options = col()
            .px_4()
            .py_3()
            .gap(px(9.))
            .child(row().justify_between().child(title("Quality")).child(text(
                if s.blender {
                    "Reference"
                } else if s.quality == Quality::Production {
                    "Faster"
                } else {
                    "Higher fidelity"
                },
                12.,
                MUTED,
            )))
            .when(!s.blender, |el| el.child(quality("quality", s, false, cx)))
            .when(s.blender, |el| el.child(text("Blender Cycles", 14., LIGHT)))
            .child(
                row()
                    .justify_between()
                    .child(title("Resolution"))
                    .child(mono(
                        format!("{} × {}", s.width, s.width * 9 / 16),
                        12.,
                        SOFT,
                    )),
            )
            .child(resolution(s, false, cx))
            .child(setting("Frame rate", rate_menu))
            .child(
                row()
                    .justify_between()
                    .child(text("Range", 13., SOFT))
                    .child(menu(
                        "range",
                        if self.range.is_some() {
                            "Selection"
                        } else {
                            "Entire film"
                        },
                        vec!["Entire film".into(), "Frame range".into()],
                        self.range.is_some() as usize,
                        cx,
                        move |studio, i, w, cx| {
                            studio.set_range((i == 1).then_some((0, frames - 1)), w, cx)
                        },
                    )),
            )
            .when(self.range.is_some(), |el| {
                el.child(
                    row()
                        .gap_2()
                        .child(text("In", 12., SOFT))
                        .child(
                            div()
                                .min_w_0()
                                .flex_1()
                                .child(Input::new(&self.fields.first).small()),
                        )
                        .child(text("Out", 12., SOFT))
                        .child(
                            div()
                                .min_w_0()
                                .flex_1()
                                .child(Input::new(&self.fields.last).small()),
                        ),
                )
            })
            .child(if total > 0 {
                row()
                    .justify_between()
                    .child(text(format!("{} frames", total), 12., SOFT))
                    .child(mono(
                        format!("{:.2} s", total as f64 / s.fps as f64),
                        12.,
                        SOFT,
                    ))
            } else {
                text(
                    format!("Use frames 0 to {} in order.", frames - 1),
                    12.,
                    RED,
                )
            })
            .child(line())
            .child(
                row()
                    .id("advanced")
                    .cursor_pointer()
                    .gap_2()
                    .hover(|s| s.bg(rgb(RAISED)))
                    .child(ic(
                        if advanced {
                            I::ChevronDown
                        } else {
                            I::ChevronRight
                        },
                        14.,
                        SOFT,
                    ))
                    .child(title("Advanced"))
                    .child(gap())
                    .when(!advanced, |el| {
                        el.child(text(
                            format!("{:+.2} EV   ·   {}°", s.exposure, s.shutter),
                            12.,
                            MUTED,
                        ))
                    })
                    .on_click(cx.listener(|s, _, _, cx| {
                        s.fields.advanced = !s.fields.advanced;
                        cx.notify()
                    })),
            )
            .when(advanced, |el| el.child(self.advanced(cx)))
            .child(line())
            .child(
                row()
                    .justify_between()
                    .child(title("Output"))
                    .when_some(self.fields.free, |el, free| {
                        el.child(text(format!("{} free", size_text(free)), 12., MUTED))
                    }),
            )
            .child(folder(self, "destination", cx))
            .child(
                Input::new(&self.fields.name)
                    .small()
                    .suffix(text(".mp4", 12., MUTED)),
            )
            .when(conflict, |el| {
                el.child(text("Choose a valid, unused name.", 12., RED))
            })
            .child(retention(s, false, cx))
            .child(setting(
                "Include audio",
                Switch::new("include")
                    .small()
                    .checked(film.audio && s.audio)
                    .disabled(!film.audio)
                    .on_change(cx.listener(|s, value: &bool, _, cx| {
                        s.settings.audio = *value;
                        cx.notify()
                    })),
            ))
            .when(!film.audio, |el| el.child(text("Silent export", 12., SOFT)))
            .when(total > 0, |el| {
                el.child(field("Working space", size_text(temp)))
                    .child(field(
                        "Est. delivery",
                        size_text(if s.retain == Retain::All {
                            output + temp
                        } else {
                            output
                        }),
                    ))
            })
            .when(insufficient, |el| {
                el.child(text(
                    "Not enough space. Choose a smaller range or another drive.",
                    12.,
                    RED,
                ))
            })
            .children(film.warnings.iter().map(|msg| text(msg.clone(), 12., GOLD)));
        let destination = self
            .state
            .destination
            .join(name)
            .join(format!("{name}.mp4"))
            .display()
            .to_string();
        let unavailable = self.system.diagnosis.is_some() && !s.blender;
        let disabled = insufficient || conflict || total == 0;
        let caption = if unavailable {
            "Check renderer"
        } else if rush {
            "Add to queue"
        } else if self.range.is_some() {
            "Render range"
        } else {
            "Render film"
        };
        col()
            .w(px(self.state.inspector))
            .flex_shrink_0()
            .bg(rgb(PANEL))
            .border_l_1()
            .border_color(rgb(LINE))
            .child(
                row()
                    .h(px(43.))
                    .flex_shrink_0()
                    .px_4()
                    .gap_2()
                    .child(ic(I::SlidersHorizontal, 16., GOLD))
                    .child(title("Render settings"))
                    .child(gap())
                    .child(mono(if s.blender { "CYCLES" } else { "OPTIX" }, 11., MUTED)),
            )
            .child(line())
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .child(options.overflow_y_scrollbar()),
            )
            .child(line())
            .child(
                col()
                    .p_3()
                    .gap_2()
                    .flex_shrink_0()
                    .child(
                        Button::new("still")
                            .w_full()
                            .h(px(32.))
                            .secondary()
                            .label(format!(
                                "Render frame  {:04}",
                                ((self.seconds() * s.fps as f64).round() as u32).min(frames - 1)
                            ))
                            .icon(Icon::new(I::Camera))
                            .disabled(unavailable || !safe_file(name))
                            .tooltip(if s.retain == Retain::All {
                                "Save PNG and linear EXR"
                            } else {
                                "Save the current frame as PNG"
                            })
                            .on_click(cx.listener(|s, _, w, cx| s.queue(Kind::Still, w, cx))),
                    )
                    .child(
                        Button::new("render")
                            .w_full()
                            .h(px(40.))
                            .primary()
                            .bg(rgb(if disabled { RAISED } else { GOLD }))
                            .text_color(rgb(if disabled { MUTED } else { INK }))
                            .icon(Icon::new(I::Clapperboard))
                            .label(caption)
                            .disabled(disabled)
                            .tooltip(if unavailable {
                                "Run diagnostics in Settings".to_owned()
                            } else {
                                destination
                            })
                            .on_click(cx.listener(|s, _, w, cx| s.queue(Kind::Movie, w, cx))),
                    ),
            )
    }
    fn advanced(&self, cx: &Context<Self>) -> Div {
        let s = &self.settings;
        let angles = [0, 45, 90, 120, 180, 270, 360];
        let shutter = menu(
            "shutter",
            format!("{}°", s.shutter),
            angles.iter().map(|v| format!("{v}°")).collect(),
            angles
                .iter()
                .position(|v| *v == s.shutter)
                .unwrap_or_default(),
            cx,
            move |s, i, _, _| s.settings.shutter = angles[i],
        );
        col()
            .gap_2()
            .child(setting(
                "Exposure",
                row()
                    .gap_2()
                    .child(
                        tool("darker", I::Minus, "Reduce a quarter stop").on_click(cx.listener(
                            |s, _, _, cx| {
                                s.settings.exposure = (s.settings.exposure - 0.25).max(-4.);
                                cx.notify()
                            },
                        )),
                    )
                    .child(mono(format!("{:+.2} EV", s.exposure), 12., LIGHT))
                    .child(
                        tool("brighter", I::Plus, "Add a quarter stop").on_click(cx.listener(
                            |s, _, _, cx| {
                                s.settings.exposure = (s.settings.exposure + 0.25).min(4.);
                                cx.notify()
                            },
                        )),
                    ),
            ))
            .child(setting("Movie shutter", shutter))
            .child(setting(
                "Renderer",
                menu(
                    "backend",
                    if s.blender { "Cycles" } else { "RG Native" },
                    vec!["RG Native · OptiX".into(), "Blender Cycles".into()],
                    s.blender as usize,
                    cx,
                    |s, i, _, _| s.settings.blender = i == 1,
                ),
            ))
            .when(s.blender, |el| {
                el.child(text(
                    "Requires Blender 5.2. Cycles can fall back to CPU.",
                    12.,
                    GOLD,
                ))
            })
            .child(text(
                "Stills use an instant shutter. The preview uses its own quick settings.",
                12.,
                MUTED,
            ))
    }
}
