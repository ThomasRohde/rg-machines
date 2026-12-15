use super::*;
use crate::updates::{self, Installer, Version};
use gpui_kit::component::{Disableable, WindowExt, dialog::DialogButtonProps, switch::Switch};
use std::time::Duration;

#[derive(Default)]
enum Phase {
    #[default]
    Idle,
    Checking,
    Downloading(Cancel, u8),
    Ready(Installer),
}

pub struct Updater {
    installed: bool,
    phase: Phase,
    error: Option<String>,
}
impl Updater {
    pub fn new() -> Self {
        Self {
            installed: updates::installed(),
            phase: Phase::Idle,
            error: None,
        }
    }
    fn cancel(&mut self) {
        if let Phase::Downloading(cancel, _) = &self.phase {
            cancel.stop();
        }
        self.phase = Phase::Idle;
        self.error = None;
    }
}
impl Drop for Updater {
    fn drop(&mut self) {
        self.cancel();
    }
}

impl Studio {
    pub fn start_updates(&self, w: &mut Window, cx: &mut Context<Self>) {
        if !self.updater.installed {
            return;
        }
        updates::sweep(&self.store.root);
        cx.spawn_in(w, async move |this, cx| {
            let mut delay = Duration::from_secs(5);
            loop {
                cx.background_executor().timer(delay).await;
                if this
                    .update_in(cx, |studio, w, cx| {
                        if studio.state.updates.due(updates::now()) {
                            studio.check_updates(w, cx);
                        }
                    })
                    .is_err()
                {
                    break;
                }
                delay = Duration::from_secs(3600);
            }
        })
        .detach();
    }

    fn check_updates(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        if self.closing || !matches!(self.updater.phase, Phase::Idle) {
            return;
        }
        self.updater.error = None;
        self.updater.phase = Phase::Checking;
        let (tx, rx) = async_channel::bounded(1);
        std::thread::spawn(move || {
            let _ = tx.send_blocking(updates::check());
        });
        cx.spawn_in(w, async move |this, cx| {
            let result = rx
                .recv()
                .await
                .unwrap_or_else(|_| Err(anyhow::anyhow!("Check interrupted. Please try again.")));
            let _ = this.update_in(cx, |s, w, cx| {
                s.updater.phase = Phase::Idle;
                match result {
                    Ok(version) => {
                        s.state.updates.record(version);
                        s.save();
                    }
                    Err(e) => s.updater.error = Some(e.to_string()),
                }
                w.refresh();
                cx.notify();
            });
        })
        .detach();
        w.refresh();
        cx.notify();
    }

    fn download_update(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        let Some(version) = self.state.updates.available() else {
            return;
        };
        if !matches!(self.updater.phase, Phase::Idle) || !self.updater.installed {
            return;
        }
        let root = self.store.root.clone();
        let cancel = Cancel::default();
        self.updater.error = None;
        self.updater.phase = Phase::Downloading(cancel.clone(), 0);
        enum Event {
            Progress(u8),
            Done(anyhow::Result<Installer>),
        }
        let (tx, rx) = async_channel::bounded(4);
        let token = cancel.clone();
        std::thread::spawn(move || {
            let result = updates::download(version, &root, &token, |percent| {
                let _ = tx.try_send(Event::Progress(percent));
            });
            let _ = tx.send_blocking(Event::Done(result));
        });
        cx.spawn_in(w, async move |this, cx| {
            loop {
                let event = rx.recv().await.unwrap_or_else(|_| {
                    Event::Done(Err(anyhow::anyhow!(
                        "Download interrupted. Please try again."
                    )))
                });
                if cancel.stopped() {
                    break;
                }
                let done = matches!(event, Event::Done(_));
                if this
                    .update_in(cx, |s, w, cx| {
                        match event {
                            Event::Progress(percent) => {
                                s.updater.phase = Phase::Downloading(cancel.clone(), percent)
                            }
                            Event::Done(Ok(installer)) => s.updater.phase = Phase::Ready(installer),
                            Event::Done(Err(e)) => {
                                s.updater.phase = Phase::Idle;
                                s.updater.error = Some(e.to_string());
                            }
                        }
                        w.refresh();
                        cx.notify();
                    })
                    .is_err()
                    || done
                {
                    break;
                }
            }
        })
        .detach();
        w.refresh();
        cx.notify();
    }

    fn busy_for_update(&self) -> bool {
        self.run.is_some()
            || self.sound.busy()
            || self.closing
            || self.opening.is_some()
            || self.system.checking.is_some()
            || self.system.cleaning
            || self.state.queue_len() != 0
    }
    fn confirm_update(&self, w: &mut Window, cx: &mut Context<Self>) {
        let Some(version) = self.state.updates.available() else {
            return;
        };
        if self.busy_for_update() || w.has_active_dialog(cx) {
            return;
        }
        let film_open = self.film.is_some();
        let unfinished = self
            .state
            .jobs
            .iter()
            .any(|j| j.stage.resumable() && j.ready > 0);
        let weak = cx.weak_entity();
        w.open_alert_dialog(cx, move |dialog,_,_| {
            let weak = weak.clone();
            dialog.title(format!("Install RG Render {version}?")).centered().width(px(450.))
                .child(text("RG Render will close and reopen after setup. Stay connected to the internet until it finishes.",14.,SOFT))
                .when(film_open, |el| el.child(text("Reopen your film from Recent. Changes to the current render settings won’t carry over.",13.,SOFT)))
                .when(unfinished, |el| el.child(text("Finish interrupted renders first if you need to reuse their frames. A new renderer may require starting them again.",13.,GOLD)))
                .button_props(DialogButtonProps::default().show_cancel(true).cancel_text("Later").ok_text("Install and restart"))
                .on_ok(move |_,w,cx| {
                    let _ = weak.update(cx, |s,cx| s.install_update(w,cx));
                    true
                })
        });
    }
    fn install_update(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        if self.busy_for_update() {
            return;
        }
        let Phase::Ready(installer) = &mut self.updater.phase else {
            return;
        };
        let result = self
            .store
            .save(&self.state)
            .map_err(|_| anyhow::anyhow!("Could not save your workspace. Check free disk space."))
            .and_then(|_| installer.launch());
        match result {
            Ok(()) => {
                self.closing = true;
                self.player.pause();
                w.remove_window();
            }
            Err(e) => {
                self.updater.error = Some(e.to_string());
                w.refresh();
                cx.notify();
            }
        }
    }

    pub fn update_button(&self, cx: &Context<Self>) -> Option<Button> {
        self.state.updates.available()?;
        let label = match self.updater.phase {
            Phase::Ready(_) => "Restart".to_owned(),
            Phase::Downloading(_, n) => format!("{n}%"),
            _ => "Update".to_owned(),
        };
        Some(
            Button::new("update-badge")
                .ghost()
                .small()
                .text_color(rgb(GOLD))
                .label(label)
                .tooltip("Review software update")
                .on_click(cx.listener(|s, _, w, cx| s.panel(Pane::Settings, w, cx))),
        )
    }

    pub fn update_panel(&self, cx: &Context<Self>) -> Div {
        let pref = &self.state.updates;
        let available = pref.available();
        let installed = self.updater.installed;
        let ready = matches!(self.updater.phase, Phase::Ready(_));
        let busy = self.busy_for_update();
        let mut actions = row().gap_1();
        let (status, color) = match &self.updater.phase {
            Phase::Checking => ("Checking GitHub…".to_string(), SOFT),
            Phase::Downloading(_, 100) => ("Verifying installer…".into(), GOLD),
            Phase::Downloading(_, n) => (format!("Downloading RG Render  ·  {n}%"), GOLD),
            Phase::Ready(_) if busy => (
                "Waiting for studio tasks and the queue to finish.".into(),
                GOLD,
            ),
            Phase::Ready(_) => ("Installer verified. Ready to restart.".into(), MINT),
            Phase::Idle => {
                if let Some(v) = available {
                    if installed {
                        actions = actions.child(
                            Button::new("download-update")
                                .small()
                                .primary()
                                .label("Download")
                                .on_click(cx.listener(|s, _, w, cx| s.download_update(w, cx))),
                        );
                    }
                    (format!("RG Render {v} is available."), GOLD)
                } else if pref.checked_today() {
                    ("RG Render is up to date.".into(), MINT)
                } else {
                    ("Check GitHub for stable releases.".into(), SOFT)
                }
            }
        };
        if ready {
            actions = actions.child(
                Button::new("restart-update")
                    .small()
                    .primary()
                    .label("Install and restart")
                    .disabled(busy)
                    .on_click(cx.listener(|s, _, w, cx| s.confirm_update(w, cx))),
            );
        }
        if ready || matches!(self.updater.phase, Phase::Downloading(..)) {
            actions = actions.child(
                Button::new("cancel-update")
                    .small()
                    .secondary()
                    .label(if ready { "Discard" } else { "Cancel" })
                    .on_click(cx.listener(|s, _, w, cx| {
                        s.updater.cancel();
                        w.refresh();
                        cx.notify()
                    })),
            );
        } else {
            actions = actions.child(
                Button::new("check-updates")
                    .small()
                    .secondary()
                    .label(if available.is_some() {
                        "Check again"
                    } else {
                        "Check for updates"
                    })
                    .disabled(matches!(self.updater.phase, Phase::Checking))
                    .on_click(cx.listener(|s, _, w, cx| s.check_updates(w, cx))),
            );
        }
        let notes = available.unwrap_or_else(Version::current).notes();
        col()
            .gap_2()
            .flex_shrink_0()
            .child(
                row()
                    .justify_between()
                    .child(text("Software updates", 14., LIGHT).font_weight(FontWeight::SEMIBOLD))
                    .child(text(format!("RG Render {}", Version::current()), 12., SOFT)),
            )
            .when(installed, |el| {
                el.child(
                    row()
                        .justify_between()
                        .child(text("Check automatically each day", 13., SOFT))
                        .child(
                            Switch::new("daily-updates")
                                .small()
                                .checked(pref.automatic)
                                .on_change(cx.listener(|s, value: &bool, w, cx| {
                                    s.state.updates.automatic = *value;
                                    s.save();
                                    if *value && s.state.updates.due(updates::now()) {
                                        s.check_updates(w, cx);
                                    }
                                    w.refresh();
                                    cx.notify();
                                })),
                        ),
                )
            })
            .when(!installed, |el| {
                el.child(text("Portable copy · Manual installation only.", 12., SOFT))
            })
            .child(text(status, 13., color))
            .when_some(self.updater.error.clone(), |el, e| {
                el.child(text(e, 12., RED))
            })
            .child(
                actions.child(
                    Button::new("release-notes")
                        .ghost()
                        .small()
                        .label(if !installed && available.is_some() {
                            "Get release"
                        } else {
                            "Release notes"
                        })
                        .on_click(move |_, _, cx| cx.open_url(&notes)),
                ),
            )
    }
}
