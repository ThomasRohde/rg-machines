use super::*;
use crate::{
    engine::{Event, Request},
    inspector,
    workspace::field,
};
use gpui_kit::component::{Disableable, WindowExt, dialog::DialogButtonProps};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Pane {
    Queue,
    Settings,
    Film,
    Audio,
}

#[derive(Default)]
pub struct System {
    pub checking: Option<Cancel>,
    pub diagnosis: Option<String>,
    pub details: Option<String>,
    pub cleaning: bool,
    pub cache_note: Option<String>,
    pub title: Option<String>,
}
fn heading(label: &str) -> Div {
    text(label.to_owned(), 14., LIGHT).font_weight(FontWeight::SEMIBOLD)
}
pub fn state_color(stage: Stage) -> u32 {
    match stage {
        Stage::Failed => RED,
        Stage::Completed => MINT,
        Stage::Waiting | Stage::Cancelled => MUTED,
        _ => GOLD,
    }
}
impl Studio {
    pub fn panel(&mut self, which: Pane, w: &mut Window, cx: &mut Context<Self>) {
        let weak = cx.weak_entity();
        if which == Pane::Settings && self.gpu.is_empty() && self.system.diagnosis.is_none() {
            self.diagnose(w, cx)
        }
        self.system.details = None;
        self.system.title = None;
        if which == Pane::Audio {
            self.sound.panel = true;
            self.sync_monitor();
        }
        let label = match which {
            Pane::Queue => "Render queue",
            Pane::Settings => "Settings",
            Pane::Film => "Film information",
            Pane::Audio => "Studio Audio",
        };
        w.open_sheet(cx, move |sheet, _, cx| {
            let content = weak
                .update(cx, |studio, cx| match which {
                    Pane::Film => studio.info_panel(cx),
                    Pane::Settings => studio.settings_panel(cx),
                    Pane::Queue => studio.queue_panel(cx),
                    Pane::Audio => studio
                        .film
                        .as_ref()
                        .map_or_else(div, |film| studio.audio_panel(film, cx)),
                })
                .unwrap_or_else(|_| div());
            sheet
                .title(heading(label))
                .size(px(match which {
                    Pane::Queue => 490.,
                    Pane::Audio => 435.,
                    _ => 405.,
                }))
                .resizable(true)
                .child(content)
                .on_close({
                    let weak = weak.clone();
                    move |_, w, cx| {
                        let _ = weak.update(cx, |s, cx| {
                            if which == Pane::Audio {
                                s.sound.pause();
                                s.sound.panel = s.film.as_ref().is_some_and(|film| film.audio_only);
                                if let Some(film) = &s.film {
                                    s.sound.channel = s.settings.track(film);
                                }
                            }
                            s.focus.focus(w, cx)
                        });
                    }
                })
        });
        cx.notify();
    }
    pub fn diagnose(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        if self.run.is_some() || self.system.checking.is_some() {
            return;
        }
        let engine = self.engine.clone();
        let token = Cancel::default();
        self.system.checking = Some(token.clone());
        self.system.diagnosis = None;
        let (tx, rx) = async_channel::bounded(1);
        std::thread::spawn(move || {
            let mut device = None;
            let result = engine.run(Request::doctor(), token, |e| {
                if let Event::Device {
                    name,
                    driver,
                    memory,
                } = e
                {
                    device = Some((name, driver, memory));
                }
            });
            let _ = tx.send_blocking((result, device));
        });
        cx.spawn_in(w, async move |this, cx| {
            if let Ok((result, device)) = rx.recv().await {
                let _ = this.update_in(cx, |s, w, cx| {
                    s.system.checking = None;
                    if let Some((name, driver, memory)) = device {
                        s.gpu = name;
                        s.device_info = format!(
                            "{} MiB  ·  Driver {}",
                            memory.unwrap_or_default(),
                            driver.unwrap_or_default()
                        );
                    }
                    if let Err(error) = result {
                        s.system.diagnosis = Some(format!("{error:#}"));
                        s.gpu.clear();
                    }
                    s.schedule(w, cx);
                    w.refresh();
                    cx.notify();
                });
            }
        })
        .detach();
        cx.notify()
    }
    fn info_panel(&self, cx: &Context<Self>) -> Div {
        let Some(film) = &self.film else { return div() };
        col()
            .gap_3()
            .child(text(film.name.clone(), 18., LIGHT).font_weight(FontWeight::SEMIBOLD))
            .child(text(self.source.to_string_lossy().to_string(), 12., SOFT))
            .child(line())
            .child(field("Duration", format!("{:.3} s", film.seconds())))
            .when(film.recording.as_ref().is_none_or(|r| r.tracks > 0), |el| {
                el.child(field("Recorded motion", format!("{} Hz", film.motion)))
            })
            .when_some(film.recording.as_ref(), |el, r| {
                el.child(field("Authored parts", r.parts.to_string()))
                    .child(field("Moving body tracks", r.tracks.to_string()))
                    .when_some(r.water.as_ref(), |el, w| {
                        el.child(field(
                            "Water trace",
                            format!("{} parts · {} Hz", w.nodes, w.hz),
                        ))
                    })
                    .when_some(r.circuit.as_ref(), |el, c| {
                        el.child(field(
                            "Circuit events",
                            format!("{} parts · {} Hz ticks", c.nodes, c.hz),
                        ))
                    })
                    .child(field("Mechanism signals", r.signal.to_string()))
                    .child(field("Impacts", r.impact.to_string()))
                    .when(r.roll > 0, |el| {
                        el.child(field("Rolls", r.roll.to_string()))
                    })
                    .when(r.bell > 0, |el| {
                        el.child(field("Bell strikes", r.bell.to_string()))
                    })
                    .when(r.chime > 0, |el| {
                        el.child(field("Chime strikes", r.chime.to_string()))
                    })
            })
            .child(field("Playback", film.timing_label()))
            .when_some(film.timing.as_ref(), |el, timing| {
                el.child(field("Source take", format!("{:.3} s", timing.take)))
                    .child(field("Sound timing", timing.sound.clone()))
            })
            .child(field(
                "Output",
                format!(
                    "{} fps  ·  {} frames",
                    self.settings.fps,
                    film.count(self.settings.fps)
                ),
            ))
            .child(field("Camera", film.camera.clone()))
            .child(field("Setting", film.space.clone()))
            .child(field(
                "Embedded audio",
                if film.audio {
                    "Stereo  ·  48 kHz"
                } else {
                    "No soundtrack"
                },
            ))
            .child(field("Soundtrack", self.settings.track(film).label()))
            .child(field("Scenery", if film.scenery { "On" } else { "Off" }))
            .children(
                film.warnings
                    .iter()
                    .map(|message| text(message.clone(), 13., GOLD)),
            )
            .child(line())
            .child(heading(&format!("{} camera shots", film.shots.len())))
            .children(film.shots.iter().enumerate().map(|(i, shot)| {
                let start = shot.start / film.speed;
                let rate = self.settings.fps;
                let frame = (start * rate as f64).ceil() as u32;
                row()
                    .id(("shot", i))
                    .gap_2()
                    .px_2()
                    .h(px(32.))
                    .rounded_md()
                    .cursor_pointer()
                    .hover(|el| el.bg(rgb(RAISED)))
                    .child(mono(format!("{:02}", i + 1), 12., GOLD))
                    .child(text(shot.label.clone(), 13., LIGHT).truncate().flex_1())
                    .child(mono(format!("{start:.3} s"), 13., SOFT))
                    .child(ic(I::ArrowUpRight, 14., MUTED))
                    .on_click(cx.listener(move |s, _, w, cx| {
                        w.close_sheet(cx);
                        s.seek(frame as f64 / rate as f64, w, cx);
                    }))
            }))
    }
    fn cache_bytes(&self) -> u64 {
        self.state
            .jobs
            .iter()
            .filter(|j| j.kind.cached() && j.stage == Stage::Completed)
            .flat_map(|j| j.outputs.iter())
            .map(|r| r.bytes)
            .sum()
    }
    pub fn trim(&mut self, all: bool, w: &mut Window, cx: &mut Context<Self>) {
        let mut size = self.cache_bytes();
        let limit = if all { 0 } else { CACHE_LIMIT };
        if self.system.cleaning || size <= limit {
            return;
        }
        let mut victims = Vec::new();
        for job in &self.state.jobs {
            if size <= limit {
                break;
            }
            if job.kind.cached() && job.stage == Stage::Completed {
                size = size.saturating_sub(job.outputs.iter().map(|o| o.bytes).sum::<u64>());
                victims.push(job.clone());
            }
        }
        if victims.is_empty() {
            return;
        }
        if self
            .player
            .media
            .as_ref()
            .is_some_and(|m| victims.iter().any(|v| v.id == m.id))
        {
            self.player.clear(w, cx)
        }
        self.system.cleaning = true;
        self.system.cache_note = None;
        let root = self.store.cache();
        let (tx, rx) = async_channel::bounded(1);
        std::thread::spawn(move || {
            let mut removed = Vec::new();
            for job in victims {
                if !job.dir.exists() || storage::evict(&job, &root).is_ok() {
                    removed.push(job.id);
                }
            }
            let _ = tx.send_blocking(removed);
        });
        cx.spawn_in(w, async move |this, cx| {
            let removed = rx.recv().await.unwrap_or_default();
            let _ = this.update_in(cx, |s, w, cx| {
                s.system.cleaning = false;
                s.state.jobs.retain(|j| !removed.contains(&j.id));
                s.system.cache_note = Some(
                    if s.cache_bytes() > limit {
                        "Some files are in use. Try again after playback stops."
                    } else {
                        "Removed completed previews and thumbnails."
                    }
                    .to_owned(),
                );
                s.fields.free = storage::available(&s.state.destination);
                s.save();
                w.refresh();
                cx.notify()
            });
        })
        .detach();
        cx.notify()
    }
    fn settings_panel(&self, cx: &Context<Self>) -> Div {
        let checking = self.system.checking.is_some();
        let ok = !self.gpu.is_empty() && self.system.diagnosis.is_none();
        let size = self.cache_bytes();
        let defaults = &self.state.defaults;
        col().gap_3().text_size(px(13.)).text_color(rgb(LIGHT))
            .child(row().gap_2().child(dot(if checking{GOLD}else if ok{MINT}else{RED}))
                .child(heading(if checking{"Checking renderer…"}else if ok{"RG Native is ready"}else{"Renderer unavailable"})))
            .when(ok,|el|el.child(text(self.gpu.clone(),14.,LIGHT)).child(text(format!("OptiX  ·  {}",self.device_info),12.,SOFT)))
            .when_some(self.system.diagnosis.clone(),|el,e|el.child(text("Check the NVIDIA driver and the Runtime folder. Film inspection only needs the reader.",13.,SOFT)).child(text(e,12.,RED)))
            .child(Button::new("probe").secondary().small().label("Run diagnostics").icon(Icon::new(I::Activity))
                .disabled(checking||self.run.is_some()).on_click(cx.listener(|s,_,w,cx|{s.diagnose(w,cx);w.refresh()})))
            .child(line())
            .child(self.update_panel(cx))
            .child(line())
            .child(heading("Defaults for new films"))
            .child(inspector::quality("default-production",defaults,true,cx))
            .child(inspector::resolution(defaults,true,cx))
            .child(inspector::retention(defaults,true,cx))
            .child(line())
            .child(heading("Output folder"))
            .child(inspector::folder(self,"set-output",cx))
            .child(text(self.state.destination.to_string_lossy().to_string(),12.,SOFT))
            .child(line())
            .child(heading("Preview cache"))
            .child(field("Completed previews",format!("{}  /  1 GiB",size_text(size))))
            .child(text("Clearing the cache keeps your films, finished renders and unfinished jobs.",12.,SOFT))
            .child(row().gap_2().child(Button::new("cache-clear").secondary().small()
                .label(if self.system.cleaning{"Clearing…"}else{"Clear cache"})
                .disabled(size==0||self.system.cleaning||self.run.is_some()).on_click(cx.listener(|s,_,w,cx|{s.trim(true,w,cx);w.refresh()})))
                .child(Button::new("appdata").ghost().small().label("Show files").on_click(cx.listener(|s,_,_,cx|cx.reveal_path(&s.store.root.join("studio.json"))))))
            .when_some(self.system.cache_note.clone(),|el,note|el.child(text(note,12.,SOFT)))
            .child(line())
            .child(text("Space to play   ·   Arrows to step   ·   F to fit   ·   F11 for fullscreen   ·   M to mute",12.,SOFT))
    }
    fn queue_panel(&self, cx: &Context<Self>) -> Div {
        let visible = |j: &&Job| j.kind != Kind::Board || j.stage != Stage::Completed;
        let mut jobs: Vec<_> = self.state.jobs.iter().filter(visible).collect();
        jobs.sort_by_key(|j| {
            if j.stage.active() {
                0
            } else if j.stage == Stage::Waiting {
                1
            } else {
                2
            }
        });
        let history = jobs.partition_point(|j| j.stage.active() || j.stage == Stage::Waiting);
        jobs[history..].reverse();
        col()
            .gap_3()
            .text_color(rgb(LIGHT))
            .text_size(px(13.))
            .child(row().gap_2().child(ic(I::ListVideo, 17., GOLD)).child(text(
                if history == 0 {
                    "No jobs waiting".to_owned()
                } else {
                    format!("{history} in queue  ·  One job at a time")
                },
                13.,
                SOFT,
            )))
            .when_some(self.system.title.clone(), |el, msg| {
                el.child(text(msg, 13., GOLD))
            })
            .when(jobs.is_empty(), |el| {
                el.child(text("Render a film or frame to see it here.", 14., SOFT))
            })
            .children(jobs.into_iter().enumerate().map(|(pos, job)| {
                let id = job.id.clone();
                let key = |key: &str| SharedString::from(format!("{key}-{id}"));
                let active = job.stage.active();
                let expanded = self.system.details.as_ref() == Some(&id);
                let mut actions = row().gap_2();
                if active || job.stage == Stage::Waiting {
                    let id = id.clone();
                    let stopping =
                        active && self.run.as_ref().is_some_and(|run| run.token.stopped());
                    actions = actions.child(
                        Button::new(key("stop"))
                            .secondary()
                            .small()
                            .label(if stopping { "Stopping…" } else { "Cancel" })
                            .disabled(stopping)
                            .on_click(cx.listener(move |s, _, w, cx| {
                                if active {
                                    if let Some(run) = &s.run
                                        && run.id == id
                                    {
                                        run.token.stop()
                                    }
                                } else if s.state.cancel_waiting(&id) {
                                    s.save()
                                }
                                w.refresh();
                                cx.notify()
                            })),
                    );
                }
                if job.stage.resumable() {
                    let id = id.clone();
                    actions = actions.child(
                        Button::new(key("resume"))
                            .small()
                            .secondary()
                            .icon(Icon::new(I::RotateCcw))
                            .label(if job.owned { "Resume" } else { "Retry" })
                            .on_click(cx.listener(move |s, _, w, cx| {
                                if let Some(j) = s
                                    .state
                                    .jobs
                                    .iter_mut()
                                    .find(|j| j.id == id && j.stage.resumable())
                                {
                                    j.stage = Stage::Waiting;
                                    j.issue = None;
                                    s.save();
                                    s.schedule(w, cx);
                                    w.refresh();
                                    cx.notify();
                                }
                            })),
                    );
                }
                if job.stage == Stage::Completed {
                    let id = id.clone();
                    let movie = job.kind != Kind::Still;
                    actions = actions.child(
                        Button::new(key("watch"))
                            .small()
                            .secondary()
                            .label(if movie { "Play" } else { "View" })
                            .icon(Icon::new(if movie { I::Play } else { I::Image }))
                            .on_click(cx.listener(move |s, _, w, cx| {
                                w.close_sheet(cx);
                                s.load_result(&id, movie, w, cx);
                            })),
                    );
                }
                if job.owned {
                    let path = if job.stage == Stage::Completed {
                        job.path()
                    } else {
                        job.dir.clone()
                    };
                    actions = actions.child(
                        Button::new(key("show"))
                            .ghost()
                            .small()
                            .label("Show files")
                            .icon(Icon::new(I::FolderOpen))
                            .on_click(cx.listener(move |s, _, w, cx| {
                                if path.exists() {
                                    cx.reveal_path(&path)
                                } else {
                                    s.system.title =
                                        Some("The destination is no longer available.".into());
                                    w.refresh()
                                }
                            })),
                    );
                }
                let more = id.clone();
                actions = actions.child(gap()).child(
                    Button::new(key("log"))
                        .small()
                        .ghost()
                        .label(if expanded { "Hide details" } else { "Details" })
                        .on_click(cx.listener(move |s, _, w, cx| {
                            s.system.details = (!expanded).then(|| more.clone());
                            w.refresh();
                            cx.notify()
                        })),
                );
                if !active
                    && job.stage != Stage::Waiting
                    && !(job.kind.cached() && job.stage == Stage::Completed)
                {
                    let id = id.clone();
                    actions = actions.child(
                        Button::new(key("forget"))
                            .small()
                            .ghost()
                            .icon(Icon::new(I::X))
                            .tooltip("Remove from history. Keep files.")
                            .on_click(cx.listener(move |s, _, w, cx| {
                                s.state.jobs.retain(|j| j.id != id || j.stage.active());
                                s.save();
                                w.refresh();
                                cx.notify()
                            })),
                    );
                }
                let settings = &job.settings;
                let label = if job.kind.cached() {
                    job.film.name.clone()
                } else {
                    job.name.clone()
                };
                col()
                    .gap_2()
                    .when(pos == history, |el| {
                        el.child(heading("History").mt_2().mb_1())
                    })
                    .child(line())
                    .child(
                        row()
                            .gap_2()
                            .mt_1()
                            .child(dot(state_color(job.stage)))
                            .child(title(label).truncate().flex_1())
                            .child(text(
                                format!("{:?}", job.stage),
                                12.,
                                state_color(job.stage),
                            )),
                    )
                    .child(text(
                        format!(
                            "{}   ·   {}   ·   {}   ·   {} fps   ·   {} / {}",
                            job.kind.label(),
                            settings.label(),
                            settings.resolution(),
                            settings.fps,
                            job.ready,
                            job.total()
                        ),
                        12.,
                        SOFT,
                    ))
                    .when(active, |el| {
                        el.child(
                            div()
                                .h(px(4.))
                                .w_full()
                                .rounded_full()
                                .bg(rgb(RAISED))
                                .child(
                                    div()
                                        .rounded_full()
                                        .h_full()
                                        .bg(rgb(GOLD))
                                        .w(relative(job.ready as f32 / job.total() as f32)),
                                ),
                        )
                    })
                    .when_some(job.issue.clone(), |el, msg| {
                        el.child(text(
                            msg,
                            12.,
                            if job.stage == Stage::Failed {
                                RED
                            } else {
                                SOFT
                            },
                        ))
                    })
                    .child(actions)
                    .when(expanded, |el| el.child(self.details(job, cx)))
            }))
    }
    fn details(&self, job: &Job, cx: &Context<Self>) -> Div {
        let log = job.log.join("\n");
        let copy = log.clone();
        col()
            .p_3()
            .rounded_md()
            .bg(rgb(INK))
            .gap_2()
            .child(field("Film", job.film.name.clone()))
            .when(matches!(job.kind, Kind::Movie | Kind::Preview), |el| {
                el.child(field("Soundtrack", job.settings.track(&job.film).label()))
            })
            .child(field(
                "Elapsed",
                clock(
                    job.elapsed
                        + if job.stage.active() {
                            self.run
                                .as_ref()
                                .map_or(0., |r| r.start.elapsed().as_secs_f64())
                        } else {
                            0.
                        },
                ),
            ))
            .child(field(
                "Frames",
                format!(
                    "{} – {}   ·   {} fps",
                    job.first, job.last, job.settings.fps
                ),
            ))
            .child(text(job.dir.to_string_lossy().to_string(), 12., SOFT))
            .child(
                Button::new("copy-log")
                    .small()
                    .secondary()
                    .label("Copy log")
                    .on_click(cx.listener(move |s, _, w, cx| {
                        cx.write_to_clipboard(ClipboardItem::new_string(copy.clone()));
                        s.system.title = Some("Log copied.".into());
                        w.refresh()
                    })),
            )
            .child(mono(
                job.log
                    .iter()
                    .rev()
                    .take(7)
                    .cloned()
                    .collect::<Vec<_>>()
                    .join("\n"),
                12.,
                SOFT,
            ))
    }

    pub fn guard_close(&mut self, w: &mut Window, cx: &mut Context<Self>) -> bool {
        if self.run.is_none() && !self.sound.busy() {
            self.save();
            return true;
        }
        if self.closing || w.has_active_dialog(cx) {
            return false;
        }
        let weak = cx.weak_entity();
        w.open_alert_dialog(cx,move|dialog,_,_|{
            let weak=weak.clone();
            dialog.title("Stop work and close?").centered().width(px(435.))
                .child(text("Active work will stop. Verified frames will be kept. Resume from the queue or generate audio again next time.",14.,SOFT))
                .button_props(DialogButtonProps::default().show_cancel(true).cancel_text("Keep rendering").ok_text("Stop and close"))
                .on_ok(move|_,w,cx|{
                    let _=weak.update(cx,|s,cx|{
                        s.closing=true;
                        s.save();
                        if let Some(run)=&s.run{run.token.stop()}
                        if let Some(work)=&s.sound.work{work.token.stop()}
                        if s.run.is_none() && !s.sound.busy(){w.remove_window()}
                        cx.notify();
                    });
                    true
                })
        });
        false
    }
}
