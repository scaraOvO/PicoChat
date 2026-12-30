use crate::net::Event;
use base64::{Engine, engine::general_purpose::STANDARD};
use cpal::{
    Sample,
    traits::{DeviceTrait, HostTrait, StreamTrait},
};
use rodio::{Decoder, OutputStream, Sink};
use serde_json::{Value as V, json};
use std::{
    io::Cursor,
    sync::{Arc, Mutex, mpsc},
    time::Duration,
};

pub enum Action {
    Record,
    Finish(String),
    Cancel,
    Load(String, Vec<u8>, V),
    Sync(String, V),
    Stop,
}
struct Capture {
    _stream: cpal::Stream,
    samples: Arc<Mutex<Vec<i16>>>,
    rate: u32,
}
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
fn capture() -> Result<Capture> {
    let device = cpal::default_host()
        .default_input_device()
        .ok_or("未找到麦克风")?;
    let config = device.default_input_config()?;
    let rate = config.sample_rate().0;
    let samples = Arc::new(Mutex::new(Vec::new()));
    let channels = config.channels() as usize;
    macro_rules! stream {
        ($t:ty) => {{
            let dst = samples.clone();
            device.build_input_stream(
                &config.clone().into(),
                move |data: &[$t], _| {
                    if let Ok(mut buf) = dst.try_lock() {
                        let remaining = (rate as usize * 60).min(3950000).saturating_sub(buf.len());
                        buf.extend(
                            data.iter()
                                .step_by(channels)
                                .take(remaining)
                                .map(|v| v.to_sample::<i16>()),
                        );
                    }
                },
                |_| {},
                None,
            )?
        }};
    }
    let stream = match config.sample_format() {
        cpal::SampleFormat::F32 => stream!(f32),
        cpal::SampleFormat::I16 => stream!(i16),
        cpal::SampleFormat::U16 => stream!(u16),
        cpal::SampleFormat::I32 => stream!(i32),
        _ => return Err("不支持此麦克风格式".into()),
    };
    stream.play()?;
    Ok(Capture {
        _stream: stream,
        samples,
        rate,
    })
}
fn wav(data: &[i16], rate: u32) -> Result<Vec<u8>> {
    let mut out = Cursor::new(Vec::new());
    let mut writer = hound::WavWriter::new(
        &mut out,
        hound::WavSpec {
            channels: 1,
            sample_rate: rate,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )?;
    for &s in data {
        writer.write_sample(s)?
    }
    writer.finalize()?;
    Ok(out.into_inner())
}
fn apply(sink: &Sink, w: &V) -> Result<()> {
    if w["kind"] != "music" {
        sink.play();
        return Ok(());
    }
    let play = w["playing"] == true;
    let offset = if play {
        (chrono::Utc::now().timestamp_millis() - w["stamp"].as_i64().unwrap_or_default()).max(0)
            as f64
            / 1000.
    } else {
        0.
    };
    let pos = (w["position"].as_f64().unwrap_or_default() + offset).clamp(0., 86400.);
    if !play {
        sink.pause()
    }
    if pos > 0.1 || sink.get_pos().as_secs_f64() > 0.1 {
        sink.try_seek(Duration::from_secs_f64(pos))?;
    }
    if play {
        sink.play()
    }
    Ok(())
}
pub fn start(events: async_channel::Sender<Event>) -> mpsc::Sender<Action> {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut rec = None;
        let mut player: Option<(String, OutputStream, Sink)> = None;
        loop {
            let action = if player.is_some() {
                match rx.recv_timeout(std::time::Duration::from_millis(200)) {
                    Ok(action) => action,
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    Err(mpsc::RecvTimeoutError::Timeout) => {
                        if player.as_ref().is_some_and(|(_, _, sink)| sink.empty())
                            && let Some((id, _, _)) = player.take()
                        {
                            let _ =
                                events.try_send(Event::Data("audioFinished", json!(id), V::Null));
                        }
                        continue;
                    }
                }
            } else if let Ok(action) = rx.recv() {
                action
            } else {
                break;
            };
            let result = (|| -> Result<()> {
                match action {
                    Action::Record => {
                        rec = Some(capture()?);
                    }
                    Action::Cancel => rec = None,
                    Action::Finish(room) => {
                        let Capture {
                            _stream,
                            samples,
                            rate,
                        } = rec.take().ok_or("未开始录音")?;
                        drop(_stream);
                        let data = samples.lock().map_err(|_| "录音失败")?;
                        if data.len() < rate as usize / 5 {
                            return Err("录音过短".into());
                        }
                        let body =
                            json!({"name":"voice.wav","data":STANDARD.encode(wav(&data,rate)?)});
                        let _ =
                            events.try_send(Event::Data("recorded", json!({"room":room}), body));
                    }
                    Action::Load(id, data, w) => {
                        let (stream, handle) = OutputStream::try_default()?;
                        let sink = Sink::try_new(&handle)?;
                        sink.pause();
                        sink.append(Decoder::new(Cursor::new(data))?);
                        apply(&sink, &w)?;
                        player = Some((id, stream, sink));
                    }
                    Action::Sync(id, w) => {
                        if let Some((key, _, sink)) = &player
                            && *key == id
                        {
                            apply(sink, &w)?
                        }
                    }
                    Action::Stop => player = None,
                }
                Ok(())
            })();
            if let Err(e) = result {
                let _ = events.try_send(Event::Fail("audio", V::Null, e.to_string()));
            }
        }
    });
    tx
}
#[test]
fn wav_roundtrip() {
    let data = wav(&[0, 42, -100], 48000).unwrap();
    assert_eq!(
        hound::WavReader::new(Cursor::new(data)).unwrap().duration(),
        3
    )
}
