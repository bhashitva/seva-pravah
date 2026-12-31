#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=0.33.0
mkdir -p .tooling/compiler build data
base="https://github.com/bhashitva/bhash/releases/download/bhash-$version"
curl -fsSL "$base/bhash-compiler-$version.jar" -o .tooling/compiler/bhash.jar
curl -fsSL "$base/bhash-compiler-$version.jar.sha256" -o .tooling/compiler/bhash.sha256
expected=$(awk '{print $1}' .tooling/compiler/bhash.sha256)
actual=$(sha256sum .tooling/compiler/bhash.jar | awk '{print $1}')
test "$expected" = "$actual"
java -jar .tooling/compiler/bhash.jar compile . -o build/seva.jar
bash scripts/build-runtime.sh
