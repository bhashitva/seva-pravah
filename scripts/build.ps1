$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$version = '0.33.0'
New-Item -ItemType Directory -Force .tooling/compiler, build, data | Out-Null
if (-not (Test-Path .tooling/compiler/bhash.jar)) {
    Invoke-WebRequest "https://github.com/bhashitva/bhash/releases/download/bhash-$version/bhash-compiler-$version.jar" -OutFile .tooling/compiler/bhash.jar
}
Invoke-WebRequest "https://github.com/bhashitva/bhash/releases/download/bhash-$version/bhash-compiler-$version.jar.sha256" -OutFile .tooling/compiler/bhash.sha256
$expected = ((Get-Content .tooling/compiler/bhash.sha256) -split '\s+')[0]
if ((Get-FileHash .tooling/compiler/bhash.jar -Algorithm SHA256).Hash.ToLower() -ne $expected) { throw 'Compiler checksum mismatch' }
java '-Dstdout.encoding=UTF-8' '-Dstderr.encoding=UTF-8' -jar .tooling/compiler/bhash.jar compile . -o build/seva.jar
if ($LASTEXITCODE -ne 0) { throw 'Bhash compilation failed' }
& "$PSScriptRoot/build-runtime.ps1"
