use super::*;

impl Studio {
    pub fn home(&self, window: &Window, cx: &Context<Self>) -> Div {
        let compact = window.viewport_size().width < px(1060.);
        let small = window.viewport_size().height < px(690.);
        let edge = px(if compact { 28. } else { 46. });
        let actions = col()
            .w_full()
            .px(edge)
            .py_3()
            .flex_shrink_0()
            .child(
                row()
                    .gap_3()
                    .child(img(self.mark.clone()).size(px(40.)))
                    .child(text("RG Render", 30., LIGHT).font_weight(FontWeight::SEMIBOLD)),
            )
            .child(text("Turn recorded machines into films.", 15., SOFT).mt_3())
            .child(
                row()
                    .gap_2()
                    .mt(px(if small { 20. } else { 32. }))
                    .child(
                        Button::new("open")
                            .primary()
                            .bg(rgb(GOLD))
                            .text_color(rgb(INK))
                            .flex_1()
                            .h(px(39.))
                            .icon(Icon::new(I::FolderOpen))
                            .label("Open film")
                            .tooltip("Open an RG Film or recording   Ctrl+O")
                            .loading(self.opening.is_some())
                            .on_click(cx.listener(|s, _, w, cx| s.choose(w, cx))),
                    )
                    .child(
                        Button::new("example")
                            .secondary()
                            .flex_1()
                            .h(px(39.))
                            .label("Try an example")
                            .on_click(cx.listener(|s, _, w, cx| {
                                s.open(s.engine.example("Breakfast Bell"), w, cx)
                            })),
                    ),
            )
            .child(
                row()
                    .mt_3()
                    .gap_2()
                    .child(ic(I::Film, 15., MUTED))
                    .child(text("Or drop a .rgfilm or .rgtake anywhere", 13., MUTED)),
            )
            .child(div().mt(px(if small { 24. } else { 40. })).child(line()))
            .child(title("Recent films").mt_4().mb_2())
            .when(self.state.recent.is_empty(), |el| {
                el.child(text("Films you open will appear here.", 13., MUTED))
            })
            .children(
                self.state
                    .recent
                    .iter()
                    .take(if small { 2 } else { 4 })
                    .enumerate()
                    .map(|(i, path)| {
                        let path = path.clone();
                        let remove = path.clone();
                        let parent = path
                            .parent()
                            .and_then(|p| p.file_name())
                            .unwrap_or_default()
                            .to_string_lossy()
                            .to_string();
                        row()
                            .id(("recent", i))
                            .h(px(33.))
                            .cursor_pointer()
                            .gap_2()
                            .rounded_md()
                            .hover(|s| s.bg(rgb(RAISED)))
                            .child(ic(I::Film, 15., MUTED))
                            .child(
                                text(
                                    path.file_stem()
                                        .unwrap_or_default()
                                        .to_string_lossy()
                                        .to_string(),
                                    13.,
                                    SOFT,
                                )
                                .truncate()
                                .flex_1(),
                            )
                            .child(text(parent, 11., MUTED).truncate().max_w(px(95.)))
                            .child(
                                Button::new(("forget-recent", i))
                                    .ghost()
                                    .xsmall()
                                    .icon(Icon::new(I::X))
                                    .tooltip("Remove from recent films")
                                    .on_click(cx.listener(move |s, _, _, cx| {
                                        cx.stop_propagation();
                                        s.state.recent.retain(|p| p != &remove);
                                        s.save();
                                        cx.notify()
                                    })),
                            )
                            .on_click(cx.listener(move |s, _, w, cx| s.open(path.clone(), w, cx)))
                    }),
            )
            .child(div().mt(px(if small { 20. } else { 36. })).child(line()))
            .child(
                text(
                    "In RG Machines, choose Watch → Share → Export for local rendering.",
                    13.,
                    SOFT,
                )
                .mt_4()
                .line_height(px(20.)),
            )
            .child(
                row()
                    .mt_2()
                    .gap_2()
                    .id("site")
                    .cursor_pointer()
                    .text_color(rgb(GOLD))
                    .hover(|s| s.text_color(rgb(LIGHT)))
                    .child("Open RG Machines")
                    .child(Icon::new(I::ArrowUpRight).small())
                    .on_click(|_, _, cx| cx.open_url("https://thomasrohde.github.io/rg-machines/")),
            );
        row()
            .flex_1()
            .min_h_0()
            .items_stretch()
            .overflow_hidden()
            .bg(rgb(PANEL))
            .child(
                div()
                    .w(px(if compact { 330. } else { 405. }))
                    .flex_shrink_0()
                    .h_full()
                    .child(
                        div()
                            .id("welcome-controls")
                            .size_full()
                            .overflow_y_scroll()
                            .child(col().min_h_full().justify_center().child(actions)),
                    ),
            )
            .child(
                div()
                    .relative()
                    .flex_1()
                    .min_w_0()
                    .overflow_hidden()
                    .child(
                        img(self.hero.clone())
                            .size_full()
                            .absolute()
                            .object_fit(ObjectFit::Cover),
                    )
                    .child(
                        row()
                            .absolute()
                            .left_5()
                            .bottom_5()
                            .px_3()
                            .py_2()
                            .rounded_md()
                            .gap_2()
                            .bg(rgba(0x111214df))
                            .child(ic(I::Clapperboard, 15., GOLD))
                            .child(title("Breakfast Bell"))
                            .child(text("·  Cinematic 4K", 12., SOFT)),
                    ),
            )
    }
}
