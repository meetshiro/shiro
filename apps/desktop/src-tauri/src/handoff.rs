//! Handoff from the Mac to the writer's iPhone or iPad: the Shiro Cloud book and scene open here,
//! shown on the phone's app switcher and Dock. The activity is the web app's address of the place,
//! which the phone app opens where it is (its plugins/phone, Native.swift, is the other side).
//!
//! The Mac app names its own type, `com.meetshiro.app.mac-place`, which only the phone app
//! claims: a place handed from the phone (`com.meetshiro.app.place`) is not claimed here, so the
//! Mac opens it in the browser, in the web app. Books on this Mac alone are never handed off.

/// The activity type the phone app takes from the Mac.
#[allow(dead_code)]
pub const ACTIVITY: &str = "com.meetshiro.app.mac-place";

#[cfg(target_os = "macos")]
mod mac {
    use objc2::rc::Retained;
    use objc2::AnyThread;
    use objc2_foundation::{NSString, NSUserActivity, NSURL};
    use std::cell::RefCell;

    thread_local! {
        static CURRENT: RefCell<Option<Retained<NSUserActivity>>> = const { RefCell::new(None) };
    }

    /// On the main thread: the place as the current activity, or none.
    pub fn set(place: Option<(String, String)>) {
        CURRENT.with(|current| {
            let mut current = current.borrow_mut();
            let Some((title, url)) = place else {
                if let Some(a) = current.take() {
                    a.invalidate();
                }
                return;
            };
            let Some(url) = NSURL::URLWithString(&NSString::from_str(&url)) else {
                return;
            };
            let activity = current.take().unwrap_or_else(|| {
                NSUserActivity::initWithActivityType(
                    NSUserActivity::alloc(),
                    &NSString::from_str(super::ACTIVITY),
                )
            });
            activity.setTitle(Some(&NSString::from_str(&title)));
            activity.setWebpageURL(Some(&url));
            activity.setEligibleForHandoff(true);
            activity.setEligibleForSearch(false);
            activity.becomeCurrent();
            *current = Some(activity);
        });
    }
}

/// The page's place, or none (`{}`): a Shiro Cloud book's scene, as the web app's address.
#[tauri::command]
pub fn handoff_set(
    app: tauri::AppHandle,
    title: Option<String>,
    url: Option<String>,
) -> Result<(), String> {
    let place = match (title, url) {
        (Some(t), Some(u)) if u.starts_with("https://") && u.len() < 2048 => Some((t, u)),
        _ => None,
    };
    #[cfg(target_os = "macos")]
    app.run_on_main_thread(move || mac::set(place))
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (app, place);
    Ok(())
}
