//! Dictation on this computer: the microphone through the system's audio (cpal), and Whisper
//! (whisper.cpp) on what it hears, primed with the book's names through its prompt. Speech is
//! cut into utterances where the writer pauses; each one is written as it settles, and the words
//! still being spoken are sent as they are guessed. The audio never leaves this computer and is
//! never written to disk. Nothing listens unless the writer starts dictation.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager, State};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

use crate::ai::{is_speech_model, models_dir, safe_name};

/// Whisper hears at 16 kHz, in one channel.
const RATE: usize = 16_000;
/// Voice detection looks at 30 ms at a time.
const FRAME: usize = RATE * 30 / 1000;
/// Sound for this many frames in a row starts an utterance (90 ms), so a click does not.
const ONSET: usize = 3;
/// A pause this long ends one (800 ms).
const PAUSE: usize = 27;
/// What came just before the voice crossed the threshold, so the first consonant is kept.
const PREROLL: usize = 10;
/// Whisper reads 30 s at most; an utterance is cut before.
const LONGEST: usize = RATE * 25;
/// Guesses at the words still being spoken, at most this often.
const PARTIAL_EVERY: Duration = Duration::from_millis(1000);

#[derive(Default)]
pub struct Dictation {
    running: Mutex<Option<Running>>,
    /// The model last loaded, kept for the next dictation: loading takes seconds.
    model: Mutex<Option<(String, Arc<WhisperContext>)>>,
    next: AtomicU64,
}

struct Running {
    id: u64,
    stop: Arc<AtomicBool>,
    worker: JoinHandle<()>,
}

#[derive(Clone, Serialize)]
struct Event {
    session: u64,
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    on: Option<bool>,
}

#[derive(Serialize)]
pub struct Installed {
    file: String,
    size: u64,
}

/// The speech models in Shiro's models folder.
#[tauri::command]
pub fn dictation_models(app: tauri::AppHandle) -> Result<Vec<Installed>, String> {
    let mut out = vec![];
    for e in std::fs::read_dir(models_dir(&app)?)
        .map_err(|e| e.to_string())?
        .flatten()
    {
        let name = e.file_name().to_string_lossy().into_owned();
        if is_speech_model(&name) {
            out.push(Installed {
                file: name,
                size: e.metadata().map(|m| m.len()).unwrap_or(0),
            });
        }
    }
    out.sort_by(|a, b| a.file.cmp(&b.file));
    Ok(out)
}

/// Whether there is a microphone to listen with.
#[tauri::command]
pub fn dictation_microphone() -> bool {
    cpal::default_host().default_input_device().is_some()
}

fn load(app: &tauri::AppHandle, file: &str) -> Result<Arc<WhisperContext>, String> {
    let name = safe_name(file)?;
    if !is_speech_model(name) {
        return Err("no-model".into());
    }
    let state = app.state::<Dictation>();
    if let Some((loaded, ctx)) = state.model.lock().unwrap().as_ref() {
        if loaded == name {
            return Ok(ctx.clone());
        }
    }
    let path = models_dir(app)?.join(name);
    if !path.is_file() {
        return Err("no-model".into());
    }
    whisper_rs::install_logging_hooks();
    let ctx = WhisperContext::new_with_params(&path, WhisperContextParameters::default())
        .map_err(|e| format!("failed: {e}"))?;
    let ctx = Arc::new(ctx);
    *state.model.lock().unwrap() = Some((name.to_string(), ctx.clone()));
    Ok(ctx)
}

/// Starts listening and returns the session's number; its words arrive as `dictation` events.
/// Errors are the codes the client shows: `no-model`, `no-microphone`, `denied`, `failed`.
#[tauri::command]
pub async fn dictation_start(
    app: tauri::AppHandle,
    model: String,
    lang: String,
    prompt: String,
) -> Result<u64, String> {
    stop_running(&app.state::<Dictation>());
    let loader = app.clone();
    let ctx = tauri::async_runtime::spawn_blocking(move || load(&loader, &model))
        .await
        .map_err(|e| e.to_string())??;
    let state = app.state::<Dictation>();
    let id = state.next.fetch_add(1, Ordering::SeqCst) + 1;
    let stop = Arc::new(AtomicBool::new(false));
    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<(), String>>();
    let lang = spoken_language(&lang);
    let flag = stop.clone();
    let emitter = app.clone();
    let worker = std::thread::spawn(move || {
        listen(&emitter, id, &ctx, lang, &prompt, &flag, ready_tx);
    });
    // The stream is opened on the worker (it cannot move between threads on every system).
    let opened = tauri::async_runtime::spawn_blocking(move || {
        ready_rx
            .recv_timeout(Duration::from_secs(10))
            .unwrap_or(Err("failed".into()))
    })
    .await
    .map_err(|e| e.to_string())?;
    if let Err(e) = opened {
        stop.store(true, Ordering::SeqCst);
        let _ = worker.join();
        return Err(e);
    }
    *state.running.lock().unwrap() = Some(Running { id, stop, worker });
    Ok(id)
}

fn stop_running(state: &Dictation) {
    let running = state.running.lock().unwrap().take();
    if let Some(r) = running {
        r.stop.store(true, Ordering::SeqCst);
        let _ = r.worker.join();
    }
}

/// Whether dictation is listening now. The desk's capture window waits for it to end before it
/// writes out a memo, so the two do not fight for the processor (docs/desk, section 3.2).
#[tauri::command]
pub fn dictation_live(state: State<'_, Dictation>) -> bool {
    state.running.lock().unwrap().is_some()
}

/// Stops listening; the last words are transcribed and sent before this returns.
#[tauri::command]
pub async fn dictation_stop(app: tauri::AppHandle, session: u64) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Dictation>();
        let mine = state
            .running
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|r| r.id == session);
        if mine {
            stop_running(&state);
        }
    })
    .await
    .map_err(|e| e.to_string())
}

/// Writes out the words of a recording already made (a voice memo in the Inbox), with the same
/// model as dictation. The body is the recording as 16 kHz mono 16-bit samples, little-endian,
/// decoded by the webview; the model, language and the book's names travel in headers,
/// percent-encoded. Errors are dictation's codes: `no-model`, `failed`.
#[tauri::command]
pub async fn dictation_transcribe(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    let header = |name: &str| -> Result<String, String> {
        request
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(crate::percent_decode)
            .transpose()
            .map(|v| v.unwrap_or_default())
    };
    let model = header("x-model")?;
    let lang = spoken_language(&header("x-lang")?);
    let prompt = header("x-prompt")?;
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("failed: expected raw samples".into());
    };
    let audio = samples_of(data);
    let loader = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let ctx = load(&loader, &model)?;
        Ok(transcribe(&ctx, lang, &prompt, &audio, false))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 16-bit little-endian samples as Whisper reads them.
fn samples_of(data: &[u8]) -> Vec<f32> {
    data.as_chunks::<2>()
        .0
        .iter()
        .map(|b| i16::from_le_bytes(*b) as f32 / 32768.0)
        .collect()
}

/// Frees the model when dictation is done for a while (Settings, a model removed).
#[tauri::command]
pub fn dictation_unload(state: State<'_, Dictation>) {
    stop_running(&state);
    *state.model.lock().unwrap() = None;
}

fn open_stream(samples: Arc<Mutex<Vec<f32>>>) -> Result<(cpal::Stream, usize), String> {
    let device = cpal::default_host()
        .default_input_device()
        .ok_or("no-microphone")?;
    let config = device
        .default_input_config()
        .map_err(|e| denied_or(e.to_string(), "no-microphone"))?;
    let rate = config.sample_rate() as usize;
    let channels = config.channels() as usize;
    let format = config.sample_format();
    let config: cpal::StreamConfig = config.into();
    let err = |_e: cpal::Error| {};
    macro_rules! build {
        ($t:ty) => {{
            let samples = samples.clone();
            device.build_input_stream::<$t, _, _>(
                config,
                move |data: &[$t], _: &cpal::InputCallbackInfo| {
                    let mono = downmix(data, channels);
                    samples.lock().unwrap().extend(mono);
                },
                err,
                None,
            )
        }};
    }
    let stream = match format {
        cpal::SampleFormat::F32 => build!(f32),
        cpal::SampleFormat::I16 => build!(i16),
        cpal::SampleFormat::U16 => build!(u16),
        cpal::SampleFormat::I32 => build!(i32),
        _ => return Err("no-microphone".into()),
    }
    .map_err(|e| denied_or(e.to_string(), "failed"))?;
    stream
        .play()
        .map_err(|e| denied_or(e.to_string(), "failed"))?;
    Ok((stream, rate))
}

/// The system's refusal reads differently on each one; any mention of permission is `denied`.
fn denied_or(message: String, otherwise: &str) -> String {
    let m = message.to_ascii_lowercase();
    if m.contains("permission") || m.contains("denied") || m.contains("not authorized") {
        "denied".into()
    } else {
        otherwise.into()
    }
}

fn emit(
    app: &tauri::AppHandle,
    session: u64,
    kind: &'static str,
    text: Option<String>,
    on: Option<bool>,
) {
    let _ = app.emit(
        "dictation",
        Event {
            session,
            kind,
            text,
            on,
        },
    );
}

fn listen(
    app: &tauri::AppHandle,
    id: u64,
    ctx: &WhisperContext,
    lang: &str,
    prompt: &str,
    stop: &AtomicBool,
    ready: std::sync::mpsc::Sender<Result<(), String>>,
) {
    let samples = Arc::new(Mutex::new(Vec::<f32>::new()));
    let (stream, rate) = match open_stream(samples.clone()) {
        Ok(s) => s,
        Err(e) => {
            let _ = ready.send(Err(e));
            return;
        }
    };
    let _ = ready.send(Ok(()));
    let mut resample = Resampler::new(rate);
    let mut cut = Utterances::default();
    let mut heard = String::new();
    let mut last_partial = Instant::now();
    // A computer too slow to guess while listening keeps up with the settled words only.
    let mut guessing = true;
    let mut speaking = false;
    let said = |audio: &[f32], heard: &mut String| {
        let text = transcribe(ctx, lang, &context(prompt, heard), audio, false);
        if !text.is_empty() {
            heard.push(' ');
            heard.push_str(&text);
            emit(app, id, "final", Some(text), None);
        }
        emit(app, id, "partial", Some(String::new()), None);
    };
    loop {
        let stopping = stop.load(Ordering::SeqCst);
        let chunk = std::mem::take(&mut *samples.lock().unwrap());
        for event in cut.push(&resample.push(&chunk)) {
            match event {
                Cut::Sound(on) => {
                    speaking = on;
                    emit(app, id, "sound", None, Some(on));
                }
                Cut::Utterance(audio) => said(&audio, &mut heard),
            }
        }
        if stopping {
            drop(stream);
            if let Some(audio) = cut.flush() {
                said(&audio, &mut heard);
            }
            break;
        }
        let current = cut.current();
        if guessing
            && speaking
            && current.len() > RATE / 2
            && last_partial.elapsed() >= PARTIAL_EVERY
        {
            let began = Instant::now();
            let text = transcribe(ctx, lang, &context(prompt, &heard), current, true);
            emit(app, id, "partial", Some(text), None);
            guessing = began.elapsed() < PARTIAL_EVERY / 2;
            last_partial = Instant::now();
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    emit(app, id, "done", None, None);
}

/// The prompt for the next utterance: the book's names and the writer's last words, then what
/// was dictated since, so Whisper carries on the sentence. Whole words, about 900 characters.
fn context(prompt: &str, heard: &str) -> String {
    let all = format!("{prompt}{heard}");
    if all.len() <= 900 {
        return all;
    }
    let head: String = prompt.chars().take(500).collect();
    let tail: String = heard
        .chars()
        .rev()
        .take(400)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    let tail = tail.split_once(' ').map(|(_, t)| t).unwrap_or(&tail);
    format!("{head} {tail}")
}

/// The language Whisper is told it hears: one Shiro is written in, English for any other.
fn spoken_language(lang: &str) -> &'static str {
    match lang {
        "fr" => "fr",
        "de" => "de",
        "es" => "es",
        "hi" => "hi",
        "ja" => "ja",
        _ => "en",
    }
}

fn transcribe(
    ctx: &WhisperContext,
    lang: &str,
    prompt: &str,
    audio: &[f32],
    partial: bool,
) -> String {
    let Ok(mut state) = ctx.create_state() else {
        return String::new();
    };
    let mut p = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    p.set_language(Some(lang));
    p.set_initial_prompt(&prompt.replace('\0', ""));
    p.set_n_threads(threads());
    p.set_no_context(true);
    p.set_single_segment(partial);
    p.set_suppress_blank(true);
    p.set_print_progress(false);
    p.set_print_realtime(false);
    p.set_print_special(false);
    p.set_print_timestamps(false);
    if state.full(p, audio).is_err() {
        return String::new();
    }
    let mut parts = vec![];
    for i in 0..state.full_n_segments() {
        let Some(seg) = state.get_segment(i) else {
            continue;
        };
        // Whisper invents words in silence ("Thank you."); a segment it doubts was speech goes.
        if !partial && seg.no_speech_probability() > 0.6 {
            continue;
        }
        if let Ok(t) = seg.to_str_lossy() {
            parts.push(t.into_owned());
        }
    }
    clean(&parts.join(" "))
}

fn threads() -> i32 {
    std::thread::available_parallelism()
        .map(|n| n.get().clamp(1, 8) as i32)
        .unwrap_or(4)
}

/// Whisper's own notes on the audio, not words: `[BLANK_AUDIO]`, `(music)`, `*laughs*`.
pub fn clean(text: &str) -> String {
    let mut out = String::new();
    let mut depth = 0i32;
    let mut star = false;
    for ch in text.chars() {
        match ch {
            '[' | '(' => depth += 1,
            ']' | ')' if depth > 0 => depth -= 1,
            '*' => star = !star,
            _ if depth == 0 && !star => out.push(ch),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// One channel from interleaved frames, as floats from -1 to 1.
fn downmix<T>(data: &[T], channels: usize) -> Vec<f32>
where
    T: cpal::Sample,
    f32: cpal::FromSample<T>,
{
    let channels = channels.max(1);
    data.chunks(channels)
        .map(|frame| {
            frame
                .iter()
                .map(|s| <f32 as cpal::FromSample<T>>::from_sample_(*s))
                .sum::<f32>()
                / frame.len() as f32
        })
        .collect()
}

/// The microphone's rate to Whisper's 16 kHz, averaging the samples each output one covers.
struct Resampler {
    step: f64,
    /// Position in the input, carried from one chunk to the next.
    at: f64,
    held: Vec<f32>,
}

impl Resampler {
    fn new(rate: usize) -> Self {
        Self {
            step: rate as f64 / RATE as f64,
            at: 0.0,
            held: vec![],
        }
    }

    fn push(&mut self, input: &[f32]) -> Vec<f32> {
        self.held.extend_from_slice(input);
        let mut out = vec![];
        while self.at + self.step <= self.held.len() as f64 {
            let from = self.at as usize;
            let to = ((self.at + self.step) as usize)
                .max(from + 1)
                .min(self.held.len());
            let slice = &self.held[from..to];
            out.push(slice.iter().sum::<f32>() / slice.len() as f32);
            self.at += self.step;
        }
        let used = self.at as usize;
        self.held.drain(..used);
        self.at -= used as f64;
        out
    }
}

#[derive(Debug, PartialEq)]
enum Cut {
    /// Sound began or ended at the microphone.
    Sound(bool),
    /// A whole utterance, ready to transcribe.
    Utterance(Vec<f32>),
}

/// Cuts the audio into utterances at the writer's pauses, by loudness against the room's noise.
#[derive(Default)]
struct Utterances {
    frame: Vec<f32>,
    /// Recent quiet frames, for the start of the next utterance.
    before: std::collections::VecDeque<Vec<f32>>,
    audio: Vec<f32>,
    loud: usize,
    quiet: usize,
    speaking: bool,
    noise: f32,
}

impl Utterances {
    fn threshold(&self) -> f32 {
        (self.noise * 3.0).max(0.01)
    }

    fn push(&mut self, input: &[f32]) -> Vec<Cut> {
        let mut out = vec![];
        for &s in input {
            self.frame.push(s);
            if self.frame.len() == FRAME {
                let frame = std::mem::take(&mut self.frame);
                self.on_frame(frame, &mut out);
            }
        }
        out
    }

    fn on_frame(&mut self, frame: Vec<f32>, out: &mut Vec<Cut>) {
        let rms = (frame.iter().map(|s| s * s).sum::<f32>() / frame.len() as f32).sqrt();
        let voiced = rms > self.threshold();
        if !self.speaking {
            if !voiced {
                self.noise = if self.noise == 0.0 {
                    rms
                } else {
                    self.noise * 0.95 + rms * 0.05
                };
            }
            self.loud = if voiced { self.loud + 1 } else { 0 };
            self.before.push_back(frame);
            if self.before.len() > PREROLL {
                self.before.pop_front();
            }
            if self.loud >= ONSET {
                self.speaking = true;
                self.quiet = 0;
                self.audio = self.before.drain(..).flatten().collect();
                out.push(Cut::Sound(true));
            }
            return;
        }
        self.audio.extend_from_slice(&frame);
        self.quiet = if voiced { 0 } else { self.quiet + 1 };
        if self.quiet >= PAUSE || self.audio.len() >= LONGEST {
            self.speaking = false;
            self.loud = 0;
            out.push(Cut::Sound(false));
            out.push(Cut::Utterance(std::mem::take(&mut self.audio)));
        }
    }

    /// The utterance under way, for a guess at its words.
    fn current(&self) -> &[f32] {
        if self.speaking {
            &self.audio
        } else {
            &[]
        }
    }

    /// What is left when the writer stops: the utterance under way, if there is one.
    fn flush(&mut self) -> Option<Vec<f32>> {
        if !self.speaking || self.audio.len() < RATE / 4 {
            return None;
        }
        self.speaking = false;
        Some(std::mem::take(&mut self.audio))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(seconds: f32, amplitude: f32) -> Vec<f32> {
        (0..(RATE as f32 * seconds) as usize)
            .map(|i| amplitude * (i as f32 * 0.07).sin())
            .collect()
    }

    #[test]
    fn hears_every_language_shiro_is_written_in() {
        for lang in ["en", "fr", "de", "es", "hi", "ja"] {
            assert_eq!(spoken_language(lang), lang);
        }
        assert_eq!(spoken_language("it"), "en");
    }

    #[test]
    fn reads_a_memo_s_samples() {
        let bytes = [0x00, 0x40, 0x00, 0xc0, 0xff, 0x7f];
        let s = samples_of(&bytes);
        assert_eq!(s.len(), 3);
        assert!((s[0] - 0.5).abs() < 1e-6);
        assert!((s[1] + 0.5).abs() < 1e-6);
        assert!(s[2] > 0.999);
        assert!(samples_of(&[1]).is_empty());
    }

    #[test]
    fn leaves_out_whispers_notes_on_the_audio() {
        assert_eq!(clean(" [BLANK_AUDIO]"), "");
        assert_eq!(
            clean(" Aelith waited. (wind blowing) *sighs*  Then she left."),
            "Aelith waited. Then she left."
        );
    }

    #[test]
    fn makes_one_channel_and_resamples_to_16_khz() {
        assert_eq!(downmix(&[0.5f32, -0.5, 1.0, 0.0], 2), vec![0.0, 0.5]);
        assert!(downmix(&[i16::MAX, i16::MAX], 1).iter().all(|s| *s > 0.99));
        let mut r = Resampler::new(48_000);
        // 100 ms at 48 kHz, in uneven chunks, is 1600 samples at 16 kHz.
        let mut n = 0;
        for chunk in [1000, 2333, 1467] {
            n += r.push(&vec![0.25; chunk]).len();
        }
        assert_eq!(n, 1600);
        let mut same = Resampler::new(16_000);
        assert_eq!(same.push(&[0.1, 0.2, 0.3]), vec![0.1, 0.2, 0.3]);
    }

    #[test]
    fn cuts_speech_at_pauses_with_a_little_before_it() {
        let mut u = Utterances::default();
        let mut events = u.push(&tone(0.5, 0.001));
        assert!(events.is_empty());
        events.extend(u.push(&tone(1.0, 0.3)));
        assert_eq!(events, vec![Cut::Sound(true)]);
        assert!(!u.current().is_empty());
        let end = u.push(&tone(1.0, 0.001));
        assert_eq!(end[0], Cut::Sound(false));
        let Cut::Utterance(audio) = &end[1] else {
            panic!("no utterance")
        };
        // The second of speech, the frames before it, and the pause that ended it.
        let secs = audio.len() as f32 / RATE as f32;
        assert!(secs > 1.2 && secs < 2.2, "{secs}");
        assert!(u.flush().is_none());
    }

    #[test]
    fn hands_over_the_utterance_under_way_when_stopped() {
        let mut u = Utterances::default();
        u.push(&tone(0.3, 0.001));
        u.push(&tone(0.6, 0.3));
        assert!(u.flush().is_some_and(|a| a.len() > RATE / 2));
        assert!(u.flush().is_none());
    }

    #[test]
    fn cuts_a_long_utterance_before_whisper_s_limit() {
        let mut u = Utterances::default();
        u.push(&tone(0.3, 0.001));
        let events = u.push(&tone(26.0, 0.3));
        assert!(events
            .iter()
            .any(|e| matches!(e, Cut::Utterance(a) if a.len() >= LONGEST)));
    }

    #[test]
    fn keeps_the_names_and_the_last_words_in_the_prompt() {
        assert_eq!(
            context("Names: Aelith.", " She waited."),
            "Names: Aelith. She waited."
        );
        let long = " word".repeat(400);
        let c = context("Names: Aelith.", &long);
        assert!(c.starts_with("Names: Aelith. word"));
        assert!(c.len() <= 920);
    }
}
