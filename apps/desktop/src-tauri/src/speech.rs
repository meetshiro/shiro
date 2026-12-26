//! Read aloud where the webview has no voices (Linux: WebKitGTK usually ships without speech).
//! Speaks one sentence at a time through the system's own synthesizer: Speech Dispatcher when it
//! is installed, so the writer's chosen voice (eSpeak NG, Piper, RHVoice) is used, else eSpeak NG.
//! Everything runs on this computer; nothing is sent anywhere. On macOS and Windows the webview
//! has the system voices and this module offers none.

use serde::Serialize;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Manager, State};

/// The languages a book is written and read in, each with a voice of the synthesizer.
const LANGS: [&str; 6] = ["en", "fr", "de", "es", "hi", "ja"];

#[derive(Clone, Copy, PartialEq, Debug)]
enum Engine {
    SpeechDispatcher,
    Espeak,
}

#[derive(Serialize)]
pub struct Voice {
    id: String,
    name: String,
    lang: String,
}

#[derive(Default)]
pub struct Speech {
    child: Mutex<Option<Child>>,
}

fn on_path(program: &str) -> bool {
    std::env::var_os("PATH")
        .map(|paths| std::env::split_paths(&paths).any(|dir| dir.join(program).is_file()))
        .unwrap_or(false)
}

fn engine() -> Option<Engine> {
    if !cfg!(target_os = "linux") {
        None
    } else if on_path("spd-say") {
        Some(Engine::SpeechDispatcher)
    } else if on_path("espeak-ng") {
        Some(Engine::Espeak)
    } else {
        None
    }
}

/// The command line for one sentence. `rate` is 1 for normal speed; the text is one argument,
/// never parsed by a shell, and a leading space keeps a sentence starting with `-` from reading
/// as an option.
fn args(engine: Engine, lang: &str, rate: f64, text: &str) -> (&'static str, Vec<String>) {
    let text = if text.starts_with('-') {
        format!(" {text}")
    } else {
        text.to_string()
    };
    match engine {
        Engine::SpeechDispatcher => {
            let r = ((rate - 1.0) * 100.0).round().clamp(-100.0, 100.0) as i32;
            let args = ["-w", "-l", lang, "-r", &r.to_string(), &text];
            ("spd-say", args.iter().map(|s| s.to_string()).collect())
        }
        Engine::Espeak => {
            let wpm = (175.0 * rate).round().clamp(80.0, 450.0) as i32;
            let args = ["-v", lang, "-s", &wpm.to_string(), &text];
            ("espeak-ng", args.iter().map(|s| s.to_string()).collect())
        }
    }
}

/// One voice per project language: the synthesizer speaks with the voice set for it.
#[tauri::command]
pub fn speech_voices() -> Vec<Voice> {
    let Some(engine) = engine() else {
        return vec![];
    };
    let name = match engine {
        Engine::SpeechDispatcher => "Speech Dispatcher",
        Engine::Espeak => "eSpeak NG",
    };
    LANGS
        .iter()
        .map(|lang| Voice {
            id: (*lang).into(),
            name: name.into(),
            lang: (*lang).into(),
        })
        .collect()
}

fn kill(speech: &Speech) -> bool {
    let Some(mut child) = speech.child.lock().unwrap().take() else {
        return false;
    };
    let running = matches!(child.try_wait(), Ok(None));
    let _ = child.kill();
    let _ = child.wait();
    running
}

/// Speaks a sentence and resolves once it is spoken, or stopped.
#[tauri::command]
pub async fn speech_speak(
    app: tauri::AppHandle,
    text: String,
    voice: String,
    rate: f64,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || speak(&app.state::<Speech>(), &text, &voice, rate))
        .await
        .map_err(|e| e.to_string())?
}

fn speak(speech: &Speech, text: &str, voice: &str, rate: f64) -> Result<(), String> {
    let engine = engine().ok_or("No voice on this computer")?;
    let lang = LANGS.into_iter().find(|l| *l == voice).unwrap_or("en");
    stop(speech, engine);
    let (program, args) = args(engine, lang, rate, text);
    let child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    let id = child.id();
    *speech.child.lock().unwrap() = Some(child);
    loop {
        {
            let mut slot = speech.child.lock().unwrap();
            match slot.as_mut() {
                Some(c) if c.id() == id => {
                    if !matches!(c.try_wait(), Ok(None)) {
                        slot.take();
                        return Ok(());
                    }
                }
                // Stopped, or another sentence took over.
                _ => return Ok(()),
            }
        }
        std::thread::sleep(Duration::from_millis(30));
    }
}

fn stop(speech: &Speech, engine: Engine) {
    // Speech Dispatcher goes on with a message whose client is gone: silence it too.
    if kill(speech) && engine == Engine::SpeechDispatcher {
        let _ = Command::new("spd-say")
            .arg("-S")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

#[tauri::command]
pub fn speech_stop(speech: State<'_, Speech>) {
    if let Some(engine) = engine() {
        stop(&speech, engine);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_one_argument_per_option_and_the_text_last() {
        let (program, a) = args(Engine::SpeechDispatcher, "fr", 1.5, "Elle attendit.");
        assert_eq!(program, "spd-say");
        assert_eq!(a, ["-w", "-l", "fr", "-r", "50", "Elle attendit."]);
        let (program, a) = args(Engine::Espeak, "en", 0.5, "-- not an option");
        assert_eq!(program, "espeak-ng");
        assert_eq!(a, ["-v", "en", "-s", "88", " -- not an option"]);
    }

    #[test]
    fn keeps_the_speed_in_range() {
        assert_eq!(args(Engine::SpeechDispatcher, "en", 4.0, "a").1[4], "100");
        assert_eq!(args(Engine::Espeak, "en", 4.0, "a").1[3], "450");
    }
}
