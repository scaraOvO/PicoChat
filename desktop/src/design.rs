use gpui::{Image, ImageFormat, Rgba, rgb};
use std::{path::PathBuf, sync::Arc};

pub const TONES: [(&str, u32, u32); 6] = [
    ("青屿", 0x007266, 0x64dbca),
    ("鸢尾", 0x6543b4, 0xcfb9ff),
    ("深海", 0x205bb1, 0xa6c8ff),
    ("蔷薇", 0xa23160, 0xffb0cc),
    ("琥珀", 0x8d5100, 0xffba70),
    ("岩灰", 0x455568, 0xbdccdf),
];

#[derive(Default)]
pub struct Preferences {
    pub tone: usize,
    pub dense: bool,
    pub notifications: bool,
    pub mode: usize,
}
impl Preferences {
    fn path() -> Option<PathBuf> {
        let (key, folder) = if cfg!(windows) {
            ("APPDATA", "PicoChat")
        } else {
            ("HOME", "Library/Application Support/PicoChat Desktop")
        };
        Some(
            PathBuf::from(std::env::var_os(key)?)
                .join(folder)
                .join("appearance.json"),
        )
    }
    pub fn load() -> Self {
        let v = Self::path()
            .and_then(|path| std::fs::read(path).ok())
            .and_then(|data| serde_json::from_slice::<serde_json::Value>(&data).ok())
            .unwrap_or_default();
        Self {
            tone: v["tone"].as_u64().unwrap_or_default().min(5) as usize,
            mode: v["mode"].as_u64().unwrap_or_default().min(2) as usize,
            dense: v["dense"] == true,
            notifications: v["notifications"] == true,
        }
    }
    pub fn save(&self) {
        if let Some(path) = Self::path() {
            let _ = std::fs::create_dir_all(path.parent().unwrap());
            let _ = std::fs::write(
                path,
                serde_json::json!({"tone":self.tone,"mode":self.mode,"dense":self.dense,"notifications":self.notifications})
                    .to_string(),
            );
        }
    }
    pub fn dark(&self, system: bool) -> bool {
        self.mode == 2 || self.mode == 0 && system
    }
}
fn mix(base: u32, seed: u32, percent: u32) -> u32 {
    [0, 8, 16]
        .into_iter()
        .map(|bit| {
            ((((base >> bit) & 255u32) * (100 - percent) + ((seed >> bit) & 255u32) * percent + 50)
                / 100)
                << bit
        })
        .sum()
}
pub struct Palette {
    pub accent: Rgba,
    pub on: Rgba,
    pub paper: Rgba,
    pub ground: Rgba,
    pub pale: Rgba,
    pub tint: Rgba,
    pub muted: Rgba,
    pub border: Rgba,
    pub ink: Rgba,
    pub base: Rgba,
    pub welcome: Arc<Image>,
    pub logo: Arc<Image>,
    pub smile: Arc<Image>,
}
impl Palette {
    pub fn new(index: usize, dark: bool) -> Self {
        let (_, day, night) = TONES[index];
        let (base, ink, on, seed) = if dark {
            (0x101214, 0xf0f3f5, 0x101417, night)
        } else {
            (0xffffff, 0x18211f, 0xffffff, day)
        };
        let tone = |a, b| mix(base, seed, if dark { b } else { a });
        let art = |src: &str| {
            Arc::new(Image::from_bytes(
                ImageFormat::Svg,
                src.replace("currentColor", &format!("#{seed:06x}"))
                    .replace("var(--on)", &format!("#{on:06x}"))
                    .replace("var(--light)", &format!("#{:06x}", tone(19, 26)))
                    .replace("var(--pale)", &format!("#{:06x}", tone(9, 12)))
                    .into_bytes(),
            ))
        };
        Self {
            accent: rgb(seed),
            on: rgb(on),
            base: rgb(base),
            ink: rgb(ink),
            paper: rgb(tone(2, 6)),
            ground: rgb(tone(5, 2)),
            pale: rgb(tone(9, 12)),
            tint: rgb(tone(19, 26)),
            muted: rgb(mix(base, ink, 68)),
            border: rgb(mix(base, ink, 13)),
            welcome: art(include_str!("../art/Welcome.svg")),
            smile: art(include_str!("../art/Smile.svg")),
            logo: art(include_str!("../art/Logo.svg")),
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn web_tones() {
        assert_eq!(mix(0xffffff, 0x007266, 19), 0xcfe4e2);
        assert_eq!(mix(0, 0xffffff, 100), 0xffffff);
        for i in 0..6 {
            for dark in [true, false] {
                let p = Palette::new(i, dark);
                assert_ne!(p.ink, p.paper)
            }
        }
    }
}
