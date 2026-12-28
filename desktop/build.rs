fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        println!("cargo:rerun-if-changed=pico.ico");
        println!("cargo:rerun-if-changed=windows.rc");
        let file = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("icon.o");
        let status = if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("gnu") {
            std::process::Command::new("x86_64-w64-mingw32-windres")
                .args(["windows.rc", "-O", "coff", "-o"])
                .arg(&file)
                .status()
        } else {
            std::process::Command::new("rc.exe")
                .args(["/nologo", "/fo"])
                .arg(&file)
                .arg("windows.rc")
                .status()
        };
        assert!(status.expect("Windows resource compiler").success());
        println!("cargo:rustc-link-arg={}", file.display());
    }
    let revision = std::process::Command::new("git")
        .args(["rev-parse", "--short=8", "HEAD"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_else(|| "local".into());
    println!("cargo:rustc-env=PICO_REV={revision}");
    println!("cargo:rerun-if-changed=../.git/HEAD");
    println!("cargo:rerun-if-changed=../.git/refs/heads/main");
}
