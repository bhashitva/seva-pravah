FROM rust:1.88.0-bookworm AS vedic
WORKDIR /build
COPY vendor/vedic-core ./vendor/vedic-core
COPY runtime ./runtime
RUN rustup target add wasm32-unknown-unknown && RUSTFLAGS='-C link-arg=--max-memory=16777216' cargo build --manifest-path runtime/Cargo.toml --locked --release --target wasm32-unknown-unknown

FROM eclipse-temurin:21-jdk AS build
WORKDIR /build
ADD https://github.com/bhashitva/bhash/releases/download/bhash-0.33.0/bhash-compiler-0.33.0.jar /tmp/bhash.jar
ADD https://github.com/bhashitva/bhash/releases/download/bhash-0.33.0/bhash-compiler-0.33.0.jar.sha256 /tmp/bhash.sha256
RUN expected=$(cut -d ' ' -f 1 /tmp/bhash.sha256) && echo "$expected  /tmp/bhash.jar" | sha256sum -c -
COPY bhash.project ./
COPY src ./src
RUN java -jar /tmp/bhash.jar compile . -o seva.jar

FROM eclipse-temurin:21-jre-jammy AS java
FROM python:3.11-slim-bookworm
ARG SEVA_REVISION=development
ENV SEVA_REVISION=$SEVA_REVISION JAVA_HOME=/opt/java/openjdk PATH=/opt/java/openjdk/bin:$PATH PYTHONUNBUFFERED=1
RUN groupadd --gid 10001 seva && useradd --uid 10001 --gid seva --no-create-home seva && mkdir -p /data && chown seva:seva /data
COPY --from=java /opt/java/openjdk /opt/java/openjdk
WORKDIR /app
COPY extensions/requirements.txt ./extensions/requirements.txt
RUN pip install --no-cache-dir -r extensions/requirements.txt
COPY --from=build --chown=seva:seva --chmod=0444 /build/seva.jar ./seva.jar
COPY --chown=seva:seva public ./public
COPY --from=vedic --chown=seva:seva /build/runtime/target/wasm32-unknown-unknown/release/seva_vedic_runtime.wasm ./public/vedic-runtime.wasm
COPY --chown=seva:seva extensions ./extensions
COPY --chown=seva:seva scripts/start_platform.py ./scripts/start_platform.py
USER seva
EXPOSE 8087
ENV JAVA_TOOL_OPTIONS="-Xms64m -Xmx384m"
ENTRYPOINT ["python","/app/scripts/start_platform.py"]
CMD ["--db=/data/seva.db","--host=0.0.0.0","--port=8087","--origin=https://itsm.bhashitva.org"]
