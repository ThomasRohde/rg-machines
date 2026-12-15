//! Compact soundtrack controls in the inspector, with a larger listening
//! surface shared by the audio sheet and audio-only workshop recordings.
use super::*;
use crate::{
    audio::{Acoustics, Environment, Operation, Track},
    audition::{self, RATE},
    inspector::{menu, setting},
    viewer::measure,
    workspace::{group, select},
};
use gpui_kit::component::{Disableable, scroll::ScrollableElement, switch::Switch};

fn time(frame: usize) -> String {
    let n = frame / (RATE / 100);
    format!("{}:{:02}.{:02}", n / 6000, (n / 100) % 60, n % 100)
}

impl Studio {
    fn tracks(&self, film: &Film, compact: bool, cx: &Context<Self>) -> Div {
        let selection = self.settings.track(film);
        group().children(
            [
                (
                    Track::Original,
                    "embedded",
                    "panel-embedded",
                    "Use the embedded stereo mix",
                ),
                (
                    Track::Studio,
                    "studio",
                    "panel-studio",
                    "Synthesize from the recorded take",
                ),
                (
                    Track::Silent,
                    "silent",
                    "panel-silent",
                    "Omit audio from preview and delivery",
                ),
            ]
            .into_iter()
            .map(|(track, id, alt, tip)| {
                let missing = track == Track::Original && !film.audio;
                select(
                    if compact { id } else { alt },
                    track.label(),
                    selection == track,
                )
                .disabled(missing || self.sound.busy())
                .tooltip(if missing {
                    "No embedded soundtrack in this recording"
                } else {
                    tip
                })
                .on_click(cx.listener(move |s, _, w, cx| s.select_track(track, w, cx)))
            }),
        )
    }

    fn audio_status(&self, track: Track) -> Div {
        let (label, color) = if let Some(work) = &self.sound.work {
            match work.command {
                Operation::Probe => ("Checking local cache…".into(), MUTED),
                Operation::Export(_) => ("Saving WAV…".into(), GOLD),
                _ => (format!("Generating  {:.0}%", work.progress * 100.), GOLD),
            }
        } else if self.sound.stopped {
            ("Cancelled".into(), SOFT)
        } else if self.sound.wave(track).is_some() {
            if track == Track::Original {
                ("Embedded  ·  16-bit stereo".into(), MINT)
            } else {
                ("Cached  ·  24-bit stereo".into(), MINT)
            }
        } else if track == Track::Silent {
            ("No audio in preview or export".into(), MUTED)
        } else {
            ("Ready to generate".into(), SOFT)
        };
        row()
            .gap_2()
            .child(dot(color))
            .child(text(label, 12., color))
    }

    fn audio_actions(&self, film: &Film, compact: bool, cx: &Context<Self>) -> Div {
        let track = self.settings.track(film);
        let mut content = col().gap_2();
        if self.sound.busy()
            && let Some(work) = &self.sound.work
        {
            content = content.child(
                row()
                    .gap_2()
                    .child(
                        div()
                            .h(px(4.))
                            .flex_1()
                            .rounded_full()
                            .bg(rgb(RAISED))
                            .child(
                                div()
                                    .h_full()
                                    .rounded_full()
                                    .bg(rgb(GOLD))
                                    .w(relative(work.progress)),
                            ),
                    )
                    .child(
                        Button::new(if compact { "stop-mix" } else { "stop-panel" })
                            .small()
                            .secondary()
                            .label(if work.token.stopped() {
                                "Stopping…"
                            } else {
                                "Cancel"
                            })
                            .disabled(work.token.stopped())
                            .on_click(cx.listener(|s, _, w, cx| {
                                if let Some(work) = &s.sound.work {
                                    work.token.stop();
                                }
                                s.sound.resume = None;
                                w.refresh();
                                cx.notify();
                            })),
                    ),
            );
        } else if self.sound.work.is_none() && self.sound.wave(track).is_some() {
            let playing = self.sound.listening.is_some();
            content = content.child(
                row()
                    .gap_1()
                    .child(
                        Button::new(if compact { "listen" } else { "panel-listen" })
                            .secondary()
                            .small()
                            .flex_1()
                            .icon(Icon::new(if playing { I::Pause } else { I::Play }))
                            .label(if playing { "Pause" } else { "Listen" })
                            .tooltip("Play the soundtrack independently of video")
                            .on_click(cx.listener(|s, _, w, cx| s.listen(w, cx))),
                    )
                    .child(
                        Button::new(if compact { "wav" } else { "panel-wav" })
                            .secondary()
                            .small()
                            .flex_1()
                            .label(if compact {
                                "Export WAV".into()
                            } else {
                                format!("Export {} WAV", track.label())
                            })
                            .tooltip(format!(
                                "Save the complete {} track at its original level",
                                track.label()
                            ))
                            .on_click(cx.listener(|s, _, w, cx| s.save_wav(w, cx))),
                    )
                    .when(self.state.muted, |el| {
                        el.child(
                            tool(
                                if compact {
                                    "monitor-mute"
                                } else {
                                    "panel-mute"
                                },
                                I::VolumeX,
                                "Playback muted. Unmute",
                            )
                            .text_color(rgb(GOLD))
                            .on_click(cx.listener(|s, _, w, cx| {
                                s.toggle_mute(w, cx);
                                w.refresh();
                            })),
                        )
                    }),
            );
        } else if track != Track::Silent && self.sound.work.is_none() {
            content = content.child(
                Button::new(if compact {
                    "generate-audio"
                } else {
                    "panel-generate"
                })
                .secondary()
                .small()
                .w_full()
                .h(px(32.))
                .text_color(rgb(GOLD))
                .icon(Icon::new(I::AudioWaveform))
                .label(if track == Track::Studio {
                    "Generate soundtrack"
                } else {
                    "Reload Original"
                })
                .on_click(cx.listener(|s, _, w, cx| {
                    s.audio_start(Operation::Generate, w, cx);
                    w.refresh();
                })),
            );
        }
        if let Some(error) = &self.sound.error {
            content = content.child(
                text(error.clone(), 12., RED)
                    .when(compact, |el| el.max_h(px(55.)).overflow_hidden()),
            );
        }
        if let Some(path) = self.sound.saved.clone() {
            content = content.child(
                Button::new(if compact { "saved" } else { "panel-saved" })
                    .ghost()
                    .small()
                    .text_color(rgb(MINT))
                    .icon(Icon::new(I::FolderOpen))
                    .label("WAV saved  ·  Show file")
                    .tooltip(path.display().to_string())
                    .on_click(cx.listener(move |_, _, _, cx| cx.reveal_path(&path))),
            );
        }
        content
    }

    pub fn audio_strip(&self, film: &Film, cx: &Context<Self>) -> Div {
        let track = self.settings.track(film);
        col()
            .gap_2()
            .child(
                row()
                    .gap_1()
                    .child(title("Studio Audio"))
                    .child(gap())
                    .child(
                        Button::new("audio-panel")
                            .small()
                            .ghost()
                            .text_color(rgb(GOLD))
                            .label("Listen & tune")
                            .child(Icon::new(I::ChevronRight).xsmall())
                            .tooltip("Compare A/B, adjust the room and export a lossless WAV")
                            .on_click(cx.listener(|s, _, w, cx| s.panel(Pane::Audio, w, cx))),
                    ),
            )
            .child(self.tracks(film, true, cx))
            .when(!film.audio, |el| {
                el.child(text("Original unavailable · no embedded mix", 12., SOFT))
            })
            .child(self.audio_status(track))
            .child(self.audio_actions(film, true, cx))
    }

    fn waveform(&self, cx: &Context<Self>) -> Div {
        let Some(wave) = self.sound.wave(self.sound.channel) else {
            return div();
        };
        let frames = wave.frames();
        let cursor = self.sound.position().min(frames);
        let played = cursor as f32 / frames as f32;
        let peaks = &wave.peaks;
        let key = &wave.receipt.key;
        let label = if wave.receipt.lufs <= -100. {
            "Silence".into()
        } else {
            format!("{:.1} LUFS", wave.receipt.lufs)
        };
        let timeline = div()
            .id("sound-waveform")
            .relative()
            .w_full()
            .h(px(84.))
            .bg(rgb(INK))
            .rounded_md()
            .cursor_pointer()
            .overflow_hidden()
            .child(measure(self.sound.timeline.clone()))
            .children(peaks.iter().enumerate().map(|(i, v)| {
                let x = i as f32 / peaks.len() as f32;
                let height = v.sqrt().clamp(0.018, 1.) * 0.9;
                div()
                    .absolute()
                    .left(relative(x))
                    .top(relative(0.5 - height / 2.))
                    .w(relative(0.7 / peaks.len() as f32))
                    .h(relative(height))
                    .bg(rgb(if x < played { GOLD } else { 0x798188 }))
            }))
            .child(
                div()
                    .absolute()
                    .left(relative(played))
                    .w(px(1.))
                    .h_full()
                    .bg(rgb(LIGHT)),
            )
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(move |s, e: &MouseDownEvent, w, cx| {
                    let bounds = s.sound.timeline.get();
                    if bounds.size.width > px(0.) {
                        let t =
                            ((e.position.x - bounds.origin.x) / bounds.size.width).clamp(0., 1.);
                        s.seek_audio(((t * frames as f32) as usize).min(frames - 1), w, cx);
                    }
                }),
            );
        col()
            .gap_2()
            .child(
                row()
                    .gap_2()
                    .child(ic(I::Headphones, 16., GOLD))
                    .child(title(format!(
                        "Listening  ·  {}",
                        self.sound.channel.label()
                    )))
                    .child(gap())
                    .child(mono(
                        format!("{} / {}", time(cursor), time(frames)),
                        12.,
                        LIGHT,
                    )),
            )
            .child(timeline)
            .child(
                row()
                    .gap_2()
                    .child(mono(format!("48 kHz   ·   {label}"), 12., SOFT))
                    .child(gap())
                    .child(mono(
                        format!("ID {}", key.get(..10).unwrap_or(key)),
                        11.,
                        MUTED,
                    ))
                    .child(
                        tool("rewind-audio", I::RotateCcw, "Return to the beginning")
                            .on_click(cx.listener(|s, _, w, cx| s.seek_audio(0, w, cx))),
                    ),
            )
    }

    fn comparison(&self, cx: &Context<Self>) -> Div {
        let matched = audition::trims(&self.sound.waves).is_some();
        let choices = [
            (Track::Original, "A  ·  Original"),
            (Track::Studio, "B  ·  Studio"),
        ];
        col().gap_2()
            .child(row().gap_2().child(title("A/B comparison")).child(gap())
                .child(text("Match levels", 12., SOFT))
                .child(Switch::new("level-match").small()
                    .checked(!self.sound.unmatched && matched).disabled(!matched)
                    .on_change(cx.listener(|s, v: &bool, w, cx| {
                        s.sound.unmatched = !*v;
                        s.sync_monitor();
                        w.refresh(); cx.notify();
                    }))))
            .child(group().children(choices.into_iter().map(|(track, label)| {
                select(label, label, track == self.sound.channel)
                    .on_click(cx.listener(move |s, _, w, cx| {
                        s.sound.channel = track;
                        if s.sound.listening.is_none() { s.listen(w, cx) } else { s.sync_monitor(); }
                        w.refresh(); cx.notify();
                    }))
            })))
            .child(text("A/B changes only what you hear here. The selected soundtrack and export level stay the same.", 12., MUTED))
    }

    fn adjust_level(&mut self, index: usize, x: Pixels, w: &mut Window, cx: &mut Context<Self>) {
        let b = self.sound.levels[index].get();
        if b.size.width > px(0.) {
            let v = (((x - b.origin.x) / b.size.width).clamp(0., 1.) * 100.).round() as u8;
            self.level_change(index, v, w, cx);
        }
    }
    fn level_change(&mut self, index: usize, value: u8, w: &mut Window, cx: &mut Context<Self>) {
        let mut params = self.settings.studio;
        if index == 0 {
            params.room = value;
        } else {
            params.ambience = value;
        }
        self.tune_audio(params, w, cx);
    }

    fn audio_level(&self, i: usize, label: &'static str, level: u8, cx: &Context<Self>) -> Div {
        let pos = level as f32 / 100.;
        let busy = self.sound.busy();
        let rail = div()
            .id(label)
            .flex_1()
            .relative()
            .h(px(24.))
            .cursor_pointer()
            .child(measure(self.sound.levels[i].clone()))
            .child(
                div()
                    .absolute()
                    .top(px(10.))
                    .h(px(4.))
                    .w_full()
                    .rounded_full()
                    .bg(rgb(LINE))
                    .child(div().w(relative(pos)).h_full().rounded_full().bg(rgb(GOLD))),
            )
            .child(
                div()
                    .absolute()
                    .top(px(6.))
                    .left(relative(pos))
                    .ml(px(-6.))
                    .size(px(12.))
                    .rounded_full()
                    .bg(rgb(LIGHT)),
            )
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(move |s, e: &MouseDownEvent, w, cx| {
                    s.adjust_level(i, e.position.x, w, cx);
                }),
            )
            .on_mouse_move(cx.listener(move |s, e: &MouseMoveEvent, w, cx| {
                if e.pressed_button == Some(MouseButton::Left) {
                    s.adjust_level(i, e.position.x, w, cx);
                }
            }));
        row()
            .gap_2()
            .child(text(label, 13., SOFT).w(px(78.)))
            .child(
                tool(
                    if i == 0 { "less-room" } else { "less-ambience" },
                    I::Minus,
                    "Reduce by 1%",
                )
                .disabled(busy || level == 0)
                .on_click(cx.listener(move |s, _, w, cx| {
                    s.level_change(i, level.saturating_sub(1), w, cx);
                })),
            )
            .child(rail)
            .child(
                tool(
                    if i == 0 { "more-room" } else { "more-ambience" },
                    I::Plus,
                    "Increase by 1%",
                )
                .disabled(busy || level == 100)
                .on_click(cx.listener(move |s, _, w, cx| {
                    s.level_change(i, (level + 1).min(100), w, cx);
                })),
            )
            .child(mono(format!("{level:>3}%"), 13., LIGHT).w(px(39.)))
    }

    fn acoustics(&self, film: &Film, cx: &Context<Self>) -> Div {
        let params = self.settings.studio;
        let environments = [Environment::Auto, Environment::Table, Environment::Room];
        let space = if film.space == "table" {
            "tabletop"
        } else {
            "room"
        };
        let names = vec![
            format!("Follow film  ·  {space}"),
            "Tabletop".into(),
            "Room".into(),
        ];
        let at = params.environment as usize;
        col().gap_2()
            .child(row().gap_2().child(title("Acoustics")).child(gap())
                .child(Button::new("audio-defaults").ghost().small().label("Reset")
                    .disabled(self.sound.busy())
                    .on_click(cx.listener(|s,_,w,cx| {
                        s.tune_audio(Acoustics { enabled: true, ..Default::default() }, w, cx);
                    }))))
            .child(setting("Environment", menu("space-type", names[at].clone(), names, at, cx,
                move |s,i,w,cx| {
                    s.tune_audio(Acoustics { environment: environments[i], ..s.settings.studio }, w, cx);
                })))
            .child(self.audio_level(0, "Room", params.room, cx))
            .child(self.audio_level(1, "Ambience", params.ambience, cx))
            .child(text("Room controls reflections and reverb. For direct sound alone, set both controls to zero.", 12., MUTED))
            .when(self.sound.wave(Track::Studio).is_some(), |el| el.child(
                Button::new("regenerate").secondary().small().label("Regenerate soundtrack")
                    .icon(Icon::new(I::RefreshCw)).disabled(self.sound.work.is_some())
                    .on_click(cx.listener(|s,_,w,cx| {
                        s.audio_start(Operation::Regenerate, w, cx); w.refresh();
                    })),
            ))
    }

    pub fn audio_panel(&self, film: &Film, cx: &Context<Self>) -> Div {
        let track = self.settings.track(film);
        let comparing = self.sound.waves.iter().all(Option::is_some);
        col()
            .gap_3()
            .child(
                row()
                    .gap_1()
                    .child(title("Soundtrack"))
                    .child(gap())
                    .child(self.audio_status(track)),
            )
            .child(self.tracks(film, false, cx))
            .when(!film.audio, |el| {
                el.child(text(
                    "Original is unavailable. This recording has no embedded soundtrack.",
                    12.,
                    SOFT,
                ))
            })
            .when(track == Track::Silent, |el| {
                el.child(text(
                    "Select Studio to synthesize audio from the recorded take.",
                    13.,
                    SOFT,
                ))
            })
            // Keep the controls under the pointer throughout a drag. A cache
            // miss removes the waveform, comparison and playback controls.
            .when(track == Track::Studio, |el| {
                el.child(line()).child(self.acoustics(film, cx))
            })
            .when(track != Track::Silent, |el| {
                el.when(self.sound.wave(self.sound.channel).is_some(), |el| {
                    el.child(self.waveform(cx))
                })
                .child(self.audio_actions(film, false, cx))
                .when(comparing && self.sound.work.is_none(), |el| {
                    el.child(line()).child(self.comparison(cx))
                })
                .when(!comparing && track == Track::Original, |el| {
                    el.child(text(
                        "Select Studio to generate a second mix for A/B listening.",
                        12.,
                        SOFT,
                    ))
                })
            })
    }

    pub fn audio_workspace(&self, film: &Film, cx: &Context<Self>) -> Div {
        let card = col().w(px(560.)).p_5().rounded_lg().bg(rgb(PANEL)).gap_3()
            .child(row().gap_2().child(ic(I::AudioWaveform, 20., GOLD))
                .child(text("Studio Audio", 17., LIGHT).font_weight(FontWeight::SEMIBOLD))
                .child(gap()).child(text("Soundtrack only", 13., GOLD)))
            .child(text(film.name.clone(), 15., LIGHT))
            .child(text("This take has parts the visual renderer cannot reproduce yet. You can listen and export the complete soundtrack here.", 13., SOFT))
            .child(line()).child(self.audio_panel(film, cx));
        div().flex_1().min_h_0().child(
            col()
                .p_5()
                .items_center()
                .child(card)
                .overflow_y_scrollbar(),
        )
    }
}
