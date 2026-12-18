use super::*;
use gpui_kit::component::Disableable;

pub fn select(id: &'static str, label: &'static str, selected: bool) -> Button {
    Button::new(id)
        .label(label)
        .small()
        .flex_1()
        .h(px(30.))
        .when(selected, |s| {
            s.secondary().text_color(rgb(GOLD)).bg(rgb(0x484035))
        })
        .when(!selected, |s| s.ghost().text_color(rgb(SOFT)))
}
pub fn group() -> Div {
    row()
        .rounded(px(6.))
        .p(px(3.))
        .bg(rgb(INK))
        .gap(px(2.))
        .flex_shrink_0()
}
pub fn field(key: &str, value: impl Into<SharedString>) -> Div {
    row()
        .justify_between()
        .gap_3()
        .child(text(key.to_owned(), 13., SOFT))
        .child(text(value, 13., LIGHT).truncate())
}
pub fn timecode(index: u32, rate: u32) -> String {
    format!(
        "{:02}:{:02}:{:02}",
        index / rate / 60,
        index / rate % 60,
        index % rate
    )
}
impl Studio {
    pub fn queue_button(&self, cx: &Context<Self>) -> Button {
        let n = self.state.queue_len();
        Button::new("queue")
            .small()
            .ghost()
            .icon(Icon::new(I::ListVideo))
            .label(if n > 0 {
                format!("Queue  {n}")
            } else {
                "Queue".to_string()
            })
            .tooltip("Render queue and history")
            .on_click(cx.listener(|s, _, w, cx| s.panel(Pane::Queue, w, cx)))
    }
    pub fn status(&self, window: &Window, cx: &Context<Self>) -> Div {
        let device = self
            .gpu
            .replace("NVIDIA GeForce ", "")
            .replace(" Laptop GPU", "");
        let wide = window.viewport_size().width >= px(1040.);
        if let (Some(job), Some(run)) = (self.active_job(), &self.run) {
            let ratio = run
                .synthesis
                .unwrap_or((job.ready as f32 / job.total() as f32).clamp(0., 1.));
            let elapsed = job.elapsed + run.start.elapsed().as_secs_f64();
            let timing = run
                .eta
                .filter(|&eta| eta > 0. && job.stage == Stage::Rendering && !run.token.stopped());
            let stage = if run.token.stopped() {
                "Stopping".into()
            } else if run.synthesis.is_some() {
                "Studio Audio".into()
            } else {
                format!("{:?}", job.stage)
            };
            let item = if job.kind.cached() {
                &job.film.name
            } else {
                &job.name
            };
            let quality = if job.kind.cached() {
                "Preview"
            } else {
                job.settings.label()
            };
            let detail = match &run.file {
                Some(file) if matches!(job.stage, Stage::Encoding | Stage::Verifying) => {
                    format!("{}  ·  {}", job.kind.label(), file)
                }
                _ => format!("{}  ·  {item}", job.kind.label()),
            };
            let first = row()
                .gap_3()
                .child(dot(GOLD))
                .child(title(stage))
                .child(
                    text(detail, 13., LIGHT)
                        .max_w(px(if wide { 255. } else { 125. }))
                        .truncate(),
                )
                .child(
                    div()
                        .rounded_full()
                        .bg(rgb(LINE))
                        .min_w(px(50.))
                        .flex_1()
                        .h(px(5.))
                        .child(
                            div()
                                .h_full()
                                .rounded_full()
                                .bg(rgb(GOLD))
                                .w(relative(ratio)),
                        ),
                )
                .child(mono(
                    if run.synthesis.is_some() {
                        format!("{:.0}%", ratio * 100.)
                    } else {
                        format!("{} / {}", job.ready, job.total())
                    },
                    13.,
                    LIGHT,
                ))
                .when_some(timing, |el, eta| {
                    el.child(text(format!("~{} left", clock(eta)), 13., GOLD))
                })
                .child(
                    Button::new("cancel")
                        .small()
                        .secondary()
                        .icon(Icon::new(I::Square))
                        .label(if run.token.stopped() {
                            "Stopping…"
                        } else {
                            "Cancel"
                        })
                        .disabled(run.token.stopped())
                        .on_click(cx.listener(|s, _, _, cx| {
                            if let Some(r) = &s.run {
                                r.token.stop()
                            }
                            cx.notify()
                        })),
                );
            let second = row()
                .gap_3()
                .child(text(
                    format!(
                        "{}  ·  {}  ·  {} fps",
                        quality,
                        job.settings.resolution(),
                        job.settings.fps
                    ),
                    12.,
                    SOFT,
                ))
                .child(text(format!("Elapsed {}", clock(elapsed)), 12., SOFT))
                .when(run.average > 0., |el| {
                    el.child(text(format!("{:.2} s/frame", run.average), 12., SOFT))
                })
                .child(gap())
                .child(text(device, 12., SOFT).truncate())
                .when_some(run.busy, |el, (load, used, total)| {
                    el.child(mono(
                        format!(
                            "{load}%   {:.1} / {:.1} GiB",
                            used as f64 / 1024.,
                            total as f64 / 1024.
                        ),
                        12.,
                        SOFT,
                    ))
                });
            return col()
                .h(px(64.))
                .bg(rgb(BASE))
                .px_4()
                .justify_center()
                .gap_1()
                .flex_shrink_0()
                .child(first)
                .child(second);
        }

        let mut bar = row()
            .h(px(38.))
            .bg(rgb(BASE))
            .px_3()
            .gap_2()
            .flex_shrink_0();
        let latest = self.state.jobs.iter().rev().find(|j| {
            !j.kind.cached() && self.film.as_ref().is_none_or(|f| j.film.digest == f.digest)
        });
        if self.opening.is_some() {
            bar = bar
                .child(dot(GOLD))
                .child(text("Checking film…", 12., SOFT));
        } else if let Some(job) = latest {
            let complete = job.stage == Stage::Completed;
            let file = job.path();
            let target = job.id.clone();
            bar = bar
                .child(dot(panels::state_color(job.stage)))
                .child(text(format!("{}  ·  {:?}", job.name, job.stage), 12., SOFT).truncate())
                .when(complete, |el| {
                    el.child(
                        Button::new("review")
                            .small()
                            .ghost()
                            .label(if job.kind == Kind::Still {
                                "View still"
                            } else {
                                "Play movie"
                            })
                            .on_click(
                                cx.listener(move |s, _, w, cx| s.load_result(&target, true, w, cx)),
                            ),
                    )
                    .child(
                        Button::new("show-output")
                            .small()
                            .ghost()
                            .label("Show file")
                            .icon(Icon::new(I::FolderOpen))
                            .tooltip(file.display().to_string())
                            .on_click(cx.listener(move |s, _, _, cx| {
                                if file.is_file() {
                                    cx.reveal_path(&file)
                                } else {
                                    s.error = Some(
                                        "The result has moved. Check your output folder.".into(),
                                    );
                                    cx.notify()
                                }
                            })),
                    )
                })
                .when(job.stage.resumable(), |el| {
                    el.child(
                        Button::new("recover")
                            .small()
                            .ghost()
                            .text_color(rgb(GOLD))
                            .label("Open queue")
                            .on_click(cx.listener(|s, _, w, cx| s.panel(Pane::Queue, w, cx))),
                    )
                });
        } else {
            bar = bar
                .child(dot(if device.is_empty() { MUTED } else { MINT }))
                .child(text(
                    if self.film.is_some() {
                        "Film loaded"
                    } else {
                        "Local workspace"
                    },
                    12.,
                    SOFT,
                ));
        }
        let hardware = if self.system.diagnosis.is_some() {
            "Check renderer settings".into()
        } else if self.system.checking.is_some() {
            "Checking renderer…".into()
        } else if device.is_empty() {
            "RG Render   1.0".into()
        } else {
            device
        };
        bar.child(gap()).child(
            text(
                hardware,
                12.,
                if self.system.diagnosis.is_some() {
                    GOLD
                } else {
                    MUTED
                },
            )
            .truncate(),
        )
    }
    pub fn workspace(&self, film: &Film, window: &Window, cx: &Context<Self>) -> Div {
        let preview = self.result_for(Kind::Preview).map(|j| j.id.clone());
        let movie = self.result_for(Kind::Movie).map(|j| j.id.clone());
        let compact = window.viewport_size().width < px(1040.);
        let building = self.state.jobs.iter().any(|j| {
            j.kind == Kind::Preview
                && j.film.digest == film.digest
                && (j.stage.active() || j.stage == Stage::Waiting)
        });
        let tools = row()
            .h(px(45.))
            .px_3()
            .gap_2()
            .flex_shrink_0()
            .bg(rgb(PANEL))
            .child(
                tool("home", I::House, "Welcome").on_click(cx.listener(|s, _, w, cx| {
                    s.player.clear(w, cx);
                    s.sound.reset();
                    s.film = None;
                    w.set_window_title("RG Render");
                    cx.notify()
                })),
            )
            .child(
                Button::new("open")
                    .small()
                    .ghost()
                    .label("Open film")
                    .icon(Icon::new(I::FolderOpen))
                    .on_click(cx.listener(|s, _, w, cx| s.choose(w, cx))),
            )
            .child(
                tool("info", I::Info, "Film information")
                    .on_click(cx.listener(|s, _, w, cx| s.panel(Pane::Film, w, cx))),
            )
            .child(gap())
            .when(!compact, |el| {
                el.child(text(
                    format!(
                        "{}    ·    {} shots    ·    {}    ·    {}",
                        film.motion_label(),
                        film.shots.len(),
                        film.timing_label(),
                        self.settings.track(film).label()
                    ),
                    13.,
                    SOFT,
                ))
            })
            .child(gap())
            .when(preview.is_none() && !film.audio_only, |el| {
                el.child(
                    Button::new("preview")
                        .small()
                        .secondary()
                        .label(if building {
                            "Generating…"
                        } else {
                            "Generate preview"
                        })
                        .icon(Icon::new(I::Play))
                        .disabled(building || self.system.diagnosis.is_some())
                        .on_click(cx.listener(|s, _, w, cx| s.queue(Kind::Preview, w, cx))),
                )
            })
            .when_some(preview, |el, id| {
                el.child(
                    Button::new("view-preview")
                        .small()
                        .secondary()
                        .when(
                            self.player.media.as_ref().is_some_and(|m| m.id == id),
                            |b| b.bg(rgb(0x484035)).text_color(rgb(GOLD)),
                        )
                        .label("Preview")
                        .tooltip("View cached preview   ·   432p   ·   12 fps")
                        .icon(Icon::new(I::MonitorPlay))
                        .on_click(cx.listener(move |s, _, w, cx| s.load_result(&id, false, w, cx))),
                )
            })
            .when_some(movie, |el, id| {
                el.child(
                    Button::new("view-final")
                        .small()
                        .secondary()
                        .when(
                            self.player.media.as_ref().is_some_and(|m| m.id == id),
                            |b| b.bg(rgb(0x484035)).text_color(rgb(GOLD)),
                        )
                        .label(
                            if self
                                .result_for(Kind::Movie)
                                .is_some_and(|j| j.total() != film.count(j.settings.fps))
                            {
                                "Clip"
                            } else {
                                "Final"
                            },
                        )
                        .tooltip("View latest rendered movie")
                        .icon(Icon::new(I::Film))
                        .on_click(cx.listener(move |s, _, w, cx| s.load_result(&id, false, w, cx))),
                )
            })
            .when(!film.audio_only, |el| {
                el.child(div().h(px(18.)).w(px(1.)).bg(rgb(LINE)))
                    .child(
                        tool("strip", I::PanelBottom, "Toggle filmstrip").on_click(cx.listener(
                            |s, _, w, cx| {
                                if s.thumbs.is_empty() {
                                    s.state.hide_strip = false;
                                    s.queue(Kind::Board, w, cx);
                                } else {
                                    s.state.hide_strip = !s.state.hide_strip;
                                }
                                s.save();
                                cx.notify()
                            },
                        )),
                    )
                    .child(
                        tool("inspector", I::PanelRight, "Render inspector").on_click(cx.listener(
                            |s, _, _, cx| {
                                s.state.hide_inspector = !s.state.hide_inspector;
                                s.save();
                                cx.notify()
                            },
                        )),
                    )
            })
            .when_some(self.update_button(cx), |el, b| el.child(b))
            .child(self.queue_button(cx))
            .child(
                tool("settings", I::Settings, "Settings")
                    .on_click(cx.listener(|s, _, w, cx| s.panel(Pane::Settings, w, cx))),
            );
        if film.audio_only {
            return col()
                .flex_1()
                .min_h_0()
                .child(tools)
                .child(line())
                .child(self.audio_workspace(film, cx));
        }
        col()
            .flex_1()
            .when(!self.view.focus, |el| el.child(tools).child(line()))
            .child(
                row()
                    .flex_1()
                    .min_h_0()
                    .items_stretch()
                    .child(self.viewer(film, cx))
                    .when(!self.state.hide_inspector && !self.view.focus, |el| {
                        el.child(
                            div()
                                .id("resize")
                                .w(px(5.))
                                .bg(rgb(PANEL))
                                .hover(|s| s.bg(rgb(GOLD)))
                                .cursor_col_resize()
                                .on_mouse_down(
                                    MouseButton::Left,
                                    cx.listener(|s, _, _, _| s.view.resizing = true),
                                ),
                        )
                        .child(self.inspector(film, cx))
                    }),
            )
    }
}
