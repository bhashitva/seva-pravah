This is Vedic core 3.1.3 from https://github.com/vedic-lang/vedic,
commit c855097c79b6222ec13ad878bf032063a9263c9a, under the included MIT license.

Seva Pravah modifications provide a host capability API, bounded execution,
captured diagnostics, and resumable source-line debugging. Input, process exit,
filesystem/package imports, and ambient time are not exposed. The interpreter
runs inside a bounded WebAssembly instance; native execution is not a security
boundary. The same artifact is used by server and browser workers.
