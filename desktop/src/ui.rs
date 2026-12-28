use gpui::{prelude::*, *};
pub struct Pico;
impl Pico {
    pub fn new(_: &mut Window, _: &mut Context<Self>) -> Self {
        Self
    }
}
impl Render for Pico {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .flex()
            .justify_center()
            .items_center()
            .child(
                img(std::sync::Arc::new(Image::from_bytes(
                    ImageFormat::Png,
                    super::LOGO.to_vec(),
                )))
                .size(px(72.)),
            )
            .child("PicoChat")
    }
}
