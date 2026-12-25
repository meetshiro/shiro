fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        link_compiler_runtime();
    }
    tauri_build::build()
}

/// whisper.cpp's Metal code asks `@available(macOS 15, *)`, which becomes a call to
/// `__isPlatformVersionAtLeast` when the app also runs on older systems
/// (bundle.macOS.minimumSystemVersion). That function lives in clang's runtime, which rustc's
/// link leaves out (`-nodefaultlibs`), so a release build fails to link without this. Development
/// builds target the running system, where the check is settled at compile time.
fn link_compiler_runtime() {
    let out = std::process::Command::new("xcrun")
        .args(["clang", "--print-resource-dir"])
        .output()
        .expect("xcrun clang --print-resource-dir: are the Xcode command line tools installed?");
    assert!(
        out.status.success(),
        "xcrun clang --print-resource-dir failed"
    );
    let dir =
        std::path::PathBuf::from(String::from_utf8_lossy(&out.stdout).trim()).join("lib/darwin");
    assert!(
        dir.join("libclang_rt.osx.a").is_file(),
        "no libclang_rt.osx.a in {}",
        dir.display()
    );
    println!("cargo:rustc-link-search=native={}", dir.display());
    println!("cargo:rustc-link-lib=static=clang_rt.osx");
}
