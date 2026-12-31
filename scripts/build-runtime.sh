#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rustup toolchain install 1.88.0 --profile minimal --no-self-update
rustup target add --toolchain 1.88.0 wasm32-unknown-unknown
RUSTFLAGS='-C link-arg=--max-memory=16777216' cargo +1.88.0 build --manifest-path runtime/Cargo.toml --locked --release --target wasm32-unknown-unknown
cp runtime/target/wasm32-unknown-unknown/release/seva_vedic_runtime.wasm public/vedic-runtime.wasm
