$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$rustupCommand = Get-Command rustup -ErrorAction SilentlyContinue
if (-not $rustupCommand) { throw 'Install Rust/rustup and add it to PATH before building the Vedic runtime.' }
rustup toolchain install 1.88.0 --profile minimal --no-self-update
if ($LASTEXITCODE -ne 0) { throw 'Rust toolchain setup failed' }
rustup target add --toolchain 1.88.0 wasm32-unknown-unknown
if ($LASTEXITCODE -ne 0) { throw 'WebAssembly target setup failed' }
$previousRustFlags = $env:RUSTFLAGS
try {
    $env:RUSTFLAGS = '-C link-arg=--max-memory=16777216'
    cargo +1.88.0 build --manifest-path runtime/Cargo.toml --locked --release --target wasm32-unknown-unknown
    if ($LASTEXITCODE -ne 0) { throw 'Vedic runtime compilation failed' }
    Copy-Item -LiteralPath runtime/target/wasm32-unknown-unknown/release/seva_vedic_runtime.wasm -Destination public/vedic-runtime.wasm
} finally {
    $env:RUSTFLAGS = $previousRustFlags
}
