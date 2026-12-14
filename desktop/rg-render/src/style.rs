pub use gpui_kit::assets::IconName as I;
use gpui_kit::{
    component::{
        Icon, Sizable, Theme, ThemeMode,
        button::{self, ButtonVariants as _},
        h_flex, v_flex,
    },
    *,
};
use std::sync::Arc;

pub const INK: u32 = 0x141516;
pub const BASE: u32 = 0x1b1c1e;
pub const PANEL: u32 = 0x222326;
pub const RAISED: u32 = 0x303135;
pub const LINE: u32 = 0x393a3d;
pub const LIGHT: u32 = 0xf4f2ee;
pub const SOFT: u32 = 0xb3b4b8;
pub const MUTED: u32 = 0x96989e;
pub const GOLD: u32 = 0xf6ba54;
pub const MINT: u32 = 0x89d7ba;
pub const RED: u32 = 0xff9c8b;
pub type Picture = Arc<RenderImage>;

pub fn image_bgra(buffer: image::RgbaImage) -> Picture {
    Arc::new(RenderImage::new([image::Frame::new(buffer)]))
}
pub fn picture(bytes: &[u8]) -> anyhow::Result<Picture> {
    let mut buffer = image::load_from_memory(bytes)?.to_rgba8();
    for p in buffer.pixels_mut() {
        p.0.swap(0, 2)
    }
    Ok(image_bgra(buffer))
}
pub fn theme(cx: &mut App) {
    Theme::change(ThemeMode::Dark, None, cx);
    Theme::update(cx, |t| {
        t.font_family = "Segoe UI".into();
        t.font_size = px(15.);
        t.radius = px(5.);
        t.radius_lg = px(7.);
        t.shadow = false;
        t.background = rgb(BASE).into();
        t.foreground = rgb(LIGHT).into();
        t.title_bar = rgb(BASE).into();
        t.title_bar_border = rgb(LINE).into();
        t.border = rgb(LINE).into();
        t.ring = rgb(GOLD).into();
        t.input = rgb(0x47474a).into();
        t.primary = rgb(GOLD).into();
        t.primary_hover = rgb(0xffcb70).into();
        t.primary_active = rgb(0xe9a739).into();
        t.primary_foreground = rgb(0x211c14).into();
        t.secondary = rgb(RAISED).into();
        t.secondary_hover = rgb(0x404146).into();
        t.secondary_active = rgb(0x4a4b50).into();
        t.secondary_foreground = rgb(LIGHT).into();
        t.muted = rgb(RAISED).into();
        t.muted_foreground = rgb(MUTED).into();
        t.accent = rgb(0x38393d).into();
        t.accent_foreground = rgb(LIGHT).into();
        t.popover = rgb(0x292a2e).into();
        t.popover_foreground = rgb(LIGHT).into();
    });
}
pub fn row() -> Div {
    h_flex().min_w_0()
}
pub fn col() -> Div {
    v_flex().min_h_0()
}
pub fn line() -> Div {
    div().flex_shrink_0().h(px(1.)).w_full().bg(rgb(LINE))
}
pub fn gap() -> Div {
    div().flex_1()
}
pub fn text(label: impl Into<SharedString>, size: f32, color: u32) -> Div {
    div()
        .text_size(px(size))
        .text_color(rgb(color))
        .child(label.into())
}
pub fn mono(label: impl Into<SharedString>, size: f32, color: u32) -> Div {
    text(label, size, color).font_family("Consolas")
}
pub fn title(label: impl Into<SharedString>) -> Div {
    text(label, 13., LIGHT).font_weight(FontWeight::SEMIBOLD)
}
pub fn ic(name: I, sz: f32, color: u32) -> Icon {
    Icon::new(name).with_size(px(sz)).text_color(rgb(color))
}
pub fn dot(color: u32) -> Div {
    div()
        .size(px(7.))
        .flex_shrink_0()
        .rounded_full()
        .bg(rgb(color))
}
pub fn tool(id: &'static str, icon: I, tip: &'static str) -> button::Button {
    button::Button::new(id)
        .ghost()
        .small()
        .icon(Icon::new(icon))
        .tooltip(tip)
}
