use super::*;
use crate::workspace::timecode;
use gpui_kit::component::Disableable;
use std::{cell::Cell, rc::Rc};

#[derive(Default)]
pub struct Viewport {
    pub timeline: Rc<Cell<Bounds<Pixels>>>,
    pub viewer: Rc<Cell<Bounds<Pixels>>>,
    pub scrub: bool,
    pub pan: Point<Pixels>,
    pub grab: Option<Point<Pixels>>,
    pub zoom: f32,
    pub focus: bool,
    pub resizing: bool,
}
pub(crate) fn measure(cell: Rc<Cell<Bounds<Pixels>>>) -> impl IntoElement {
    canvas(move |bounds, _, _| cell.set(bounds), |_, _, _, _| {})
        .absolute()
        .size_full()
}
impl Studio {
    pub fn zoom(&mut self, level: f32) {
        self.view.zoom = level.clamp(1., 6.);
        let b = self.view.viewer.get().size;
        let extent = (self.view.zoom - 1.) / 2.;
        self.view.pan.x = self.view.pan.x.clamp(-b.width * extent, b.width * extent);
        self.view.pan.y = self.view.pan.y.clamp(-b.height * extent, b.height * extent);
    }
    pub fn full(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        self.view.focus = !w.is_fullscreen();
        w.toggle_fullscreen();
        cx.notify();
    }
    pub fn drag(&mut self, event: &MouseMoveEvent, w: &mut Window, cx: &mut Context<Self>) {
        if event.pressed_button != Some(MouseButton::Left) {
            self.release();
            return;
        }
        if self.view.scrub {
            self.scrub_to(event.position.x, w, cx)
        } else if self.view.resizing {
            self.state.inspector =
                f32::from(w.viewport_size().width - event.position.x).clamp(268., 425.);
            cx.notify();
        } else if let Some(origin) = self.view.grab {
            self.view.pan = event.position - origin;
            self.zoom(self.view.zoom);
            cx.notify();
        }
    }
    pub fn release(&mut self) {
        if self.view.resizing {
            self.save()
        }
        self.view.scrub = false;
        self.view.resizing = false;
        self.view.grab = None;
    }
    fn scrub_to(&mut self, x: Pixels, w: &mut Window, cx: &mut Context<Self>) {
        let Some(film) = &self.film else { return };
        let b = self.view.timeline.get();
        if b.size.width <= px(0.) {
            return;
        }
        let at = ((x - b.origin.x) / b.size.width).clamp(0., 1.) as f64;
        let sec = (film.seconds() * at)
            .min((film.count(self.settings.fps) - 1) as f64 / self.settings.fps as f64);
        self.seek(sec, w, cx);
    }
    pub fn viewer(&self, film: &Film, cx: &Context<Self>) -> Div {
        let at = self.seconds();
        let current = (at * THUMB_RATE as f64).round() as u32;
        let chosen = self
            .thumbs
            .range(..=current)
            .next_back()
            .or_else(|| self.thumbs.first_key_value());
        let pic = self
            .player
            .image
            .as_ref()
            .or(self.live.as_ref())
            .or_else(|| chosen.map(|(_, p)| p));
        let zoom = self.view.zoom.max(1.);
        let viewer = div()
            .flex_1()
            .min_h_0()
            .min_w_0()
            .relative()
            .flex()
            .items_center()
            .justify_center()
            .overflow_hidden()
            .bg(rgb(0x101112))
            .child(measure(self.view.viewer.clone()))
            .when_some(pic, |el, p| {
                el.child(
                    img(p.clone())
                        .absolute()
                        .w(relative(zoom))
                        .h(relative(zoom))
                        .left(relative((1. - zoom) / 2.))
                        .top(relative((1. - zoom) / 2.))
                        .ml(self.view.pan.x)
                        .mt(self.view.pan.y)
                        .object_fit(ObjectFit::Contain),
                )
            })
            .when(pic.is_none(), |el| {
                el.child(
                    col()
                        .items_center()
                        .gap_3()
                        .child(ic(I::Clapperboard, 30., MUTED))
                        .child(text(
                            if self.player.loading {
                                "Opening result…"
                            } else if self.error.is_some() || self.system.diagnosis.is_some() {
                                "Preview unavailable"
                            } else if self.state.jobs.iter().any(|j| {
                                j.film.digest == film.digest
                                    && (j.stage.active() || j.stage == Stage::Waiting)
                            }) {
                                "Preparing first frame…"
                            } else {
                                "Generate a preview or resume from the queue"
                            },
                            14.,
                            SOFT,
                        )),
                )
            })
            .when(zoom > 1., |el| el.cursor_move())
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|s, e: &MouseDownEvent, w, cx| {
                    s.focus.focus(w, cx);
                    if e.click_count == 2 && !w.is_fullscreen() {
                        s.view.focus = !s.view.focus;
                        cx.notify()
                    } else if s.view.zoom > 1. {
                        s.view.grab = Some(e.position - s.view.pan)
                    }
                }),
            )
            .on_scroll(cx.listener(|s, e: &ScrollEvent, _, cx| {
                let d = f32::from(e.delta.pixel_delta(px(16.)).y);
                s.zoom(s.view.zoom.max(1.) * (d * 0.004).exp());
                cx.notify()
            }));
        col()
            .flex_1()
            .min_w_0()
            .child(viewer)
            .child(self.transport(film, cx))
            .when(!self.view.focus, |el| el.child(self.timeline(film, cx)))
    }
    fn transport(&self, film: &Film, cx: &Context<Self>) -> Div {
        let media = self.player.media.as_ref();
        let playing = self.player.playing || self.sound.resume.is_some();
        let s = &self.settings;
        let track = media
            .filter(|m| m.kind != Kind::Preview)
            .map_or_else(|| s.track(film), |m| m.track);
        let has_audio = track != crate::audio::Track::Silent;
        let at = self.seconds();
        let display = media.map_or(s.fps, |m| m.rate);
        let n = (at * display as f64).round() as u32;
        let len = film.count(display);
        let compact = self.view.viewer.get().size.width < px(720.);
        let in_render = self
            .active_job()
            .is_some_and(|j| j.film.digest == film.digest)
            && self.live.is_some()
            && media.is_none();
        let mode = if let Some(m) = media {
            match m.kind {
                Kind::Movie if m.count != film.count(m.rate) => "Clip",
                Kind::Movie => "Final",
                Kind::Still => "Still",
                _ => "Preview",
            }
        } else if in_render {
            "Rendering"
        } else if self.live.is_some() {
            "Frame"
        } else {
            "Filmstrip"
        };
        let ready = self.result_for(Kind::Preview).is_some()
            || media.is_some_and(|m| m.kind == Kind::Movie);
        let tip = if playing {
            "Pause   Space"
        } else if !ready {
            "Generate a playable preview   Space"
        } else {
            "Play   Space"
        };
        row()
            .bg(rgb(PANEL))
            .gap_1()
            .h(px(45.))
            .px_3()
            .flex_shrink_0()
            .child(
                text(
                    if !compact && media.is_some_and(|m| m.kind != Kind::Still) {
                        format!("{mode}  ·  {}", track.label())
                    } else {
                        mode.to_owned()
                    },
                    12.,
                    GOLD,
                )
                .font_weight(FontWeight::SEMIBOLD)
                .mr_1(),
            )
            .when(!compact, |el| {
                el.child(
                    text(
                        if mode == "Filmstrip" {
                            "Sampled frames"
                        } else {
                            film.shot(at)
                        }
                        .to_owned(),
                        12.,
                        SOFT,
                    )
                    .max_w(px(106.))
                    .truncate(),
                )
            })
            .child(gap())
            .child(
                tool("prev", I::StepBack, "Previous frame   ←")
                    .on_click(cx.listener(|s, _, w, cx| s.step(-1, w, cx))),
            )
            .child(
                tool("play", if playing { I::Pause } else { I::Play }, tip)
                    .secondary()
                    .on_click(cx.listener(|s, _, w, cx| s.play(w, cx))),
            )
            .child(
                tool("next", I::StepForward, "Next frame   →")
                    .on_click(cx.listener(|s, _, w, cx| s.step(1, w, cx))),
            )
            .child(mono(timecode(n, display), 14., LIGHT).ml_2())
            .when(!compact, |el| {
                el.child(mono(format!(" / {}", timecode(len, display)), 13., MUTED))
            })
            .child(
                tool(
                    "sound",
                    if self.state.muted || !has_audio {
                        I::VolumeX
                    } else {
                        I::Volume2
                    },
                    if self.state.muted {
                        "Unmute   M"
                    } else {
                        "Mute playback   M"
                    },
                )
                .disabled(!has_audio)
                .on_click(cx.listener(|s, _, w, cx| s.toggle_mute(w, cx))),
            )
            .child(gap())
            .when(!compact, |el| {
                el.child(tool("out", I::ZoomOut, "Zoom out").on_click(cx.listener(
                    |s, _, _, cx| {
                        s.zoom(s.view.zoom / 1.3);
                        cx.notify()
                    },
                )))
            })
            .child(
                Button::new("fit")
                    .small()
                    .ghost()
                    .label(if self.view.zoom <= 1. {
                        "Fit".into()
                    } else {
                        format!("{:.1}×", self.view.zoom)
                    })
                    .tooltip("Fit to viewer   F")
                    .on_click(cx.listener(|s, _, _, cx| {
                        s.zoom(1.);
                        cx.notify()
                    })),
            )
            .when(!compact, |el| {
                el.child(
                    tool("in", I::ZoomIn, "Zoom in").on_click(cx.listener(|s, _, _, cx| {
                        s.zoom(s.view.zoom * 1.3);
                        cx.notify()
                    })),
                )
            })
            .child(
                tool(
                    "focus",
                    if self.view.focus {
                        I::Minimize2
                    } else {
                        I::Maximize2
                    },
                    "Maximize viewer   Tab",
                )
                .on_click(cx.listener(|s, _, w, cx| {
                    if w.is_fullscreen() {
                        s.full(w, cx)
                    } else {
                        s.view.focus = !s.view.focus;
                        cx.notify()
                    }
                })),
            )
            .child(
                tool("full", I::Fullscreen, "Fullscreen   F11")
                    .on_click(cx.listener(|s, _, w, cx| s.full(w, cx))),
            )
    }
    fn timeline(&self, film: &Film, cx: &Context<Self>) -> Div {
        let ratio = (self.seconds() / film.seconds()).clamp(0., 1.) as f32;
        let short = self.state.hide_strip
            || self.thumbs.is_empty()
                && !self
                    .active_job()
                    .is_some_and(|j| j.kind == Kind::Board && j.film.digest == film.digest);
        let width = f32::from(self.view.timeline.get().size.width);
        let cells = board_indices(film);
        let track = div()
            .relative()
            .h(px(if short { 27. } else { 90. }))
            .cursor_pointer()
            .child(measure(self.view.timeline.clone()))
            .child(
                div()
                    .absolute()
                    .h(px(2.))
                    .top(px(21.))
                    .w_full()
                    .bg(rgb(LINE)),
            )
            .child(
                div()
                    .absolute()
                    .h(px(2.))
                    .top(px(21.))
                    .w(relative(ratio))
                    .bg(rgb(GOLD)),
            )
            .children(film.shots.iter().take(128).map(|shot| {
                let left = (shot.start / film.duration) as f32;
                let span = (shot.end - shot.start) as f32 / film.duration as f32;
                row()
                    .absolute()
                    .left(relative(left))
                    .top_0()
                    .h(px(17.))
                    .w(relative(span))
                    .gap_1()
                    .overflow_hidden()
                    .child(div().h(px(8.)).w(px(2.)).bg(rgb(MUTED)).flex_shrink_0())
                    .when(
                        width * span > (shot.label.chars().count() as f32 * 6.5 + 14.),
                        |el| el.child(text(shot.label.clone(), 11., SOFT).truncate()),
                    )
            }))
            .when(!short, |el| {
                el.child(row().absolute().w_full().top(px(28.)).gap(px(2.)).children(
                    cells.into_iter().map(|index| {
                        div()
                            .flex_1()
                            .min_w_0()
                            .h(px(60.))
                            .overflow_hidden()
                            .bg(rgb(RAISED))
                            .rounded(px(2.))
                            .when_some(self.thumbs.get(&index), |el, p| {
                                el.child(img(p.clone()).size_full().object_fit(ObjectFit::Cover))
                            })
                    }),
                ))
            })
            .child(
                div()
                    .absolute()
                    .left(relative(ratio))
                    .top(px(17.))
                    .ml(px(-1.))
                    .bottom_0()
                    .w(px(2.))
                    .bg(rgb(GOLD))
                    .child(
                        div()
                            .absolute()
                            .w(px(10.))
                            .h(px(8.))
                            .rounded(px(2.))
                            .ml(px(-4.))
                            .bg(rgb(GOLD)),
                    ),
            )
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|s, e: &MouseDownEvent, w, cx| {
                    s.focus.focus(w, cx);
                    s.view.scrub = true;
                    s.scrub_to(e.position.x, w, cx);
                }),
            );
        col()
            .px_4()
            .pt_2()
            .pb_2()
            .bg(rgb(BASE))
            .flex_shrink_0()
            .child(track)
    }
}
