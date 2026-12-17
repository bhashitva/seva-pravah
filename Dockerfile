FROM eclipse-temurin:21-jdk AS build
WORKDIR /build
ADD https://github.com/bhashitva/bhash/releases/download/bhash-0.33.0/bhash-compiler-0.33.0.jar /tmp/bhash.jar
ADD https://github.com/bhashitva/bhash/releases/download/bhash-0.33.0/bhash-compiler-0.33.0.jar.sha256 /tmp/bhash.sha256
RUN expected=$(cut -d ' ' -f 1 /tmp/bhash.sha256) && echo "$expected  /tmp/bhash.jar" | sha256sum -c -
COPY bhash.project ./
COPY src ./src
RUN java -jar /tmp/bhash.jar compile . -o seva.jar

FROM eclipse-temurin:21-jre
ARG SEVA_REVISION=development
ENV SEVA_REVISION=$SEVA_REVISION
RUN groupadd --gid 10001 seva && useradd --uid 10001 --gid seva --no-create-home seva && mkdir -p /data && chown seva:seva /data
WORKDIR /app
COPY --from=build --chown=seva:seva --chmod=0444 /build/seva.jar ./seva.jar
COPY --chown=seva:seva public ./public
USER seva
EXPOSE 8087
ENV JAVA_TOOL_OPTIONS="-Xms64m -Xmx512m"
ENTRYPOINT ["java","-jar","/app/seva.jar"]
CMD ["--db=/data/seva.db","--host=0.0.0.0","--port=8087","--origin=https://itsm.bhashitva.org"]
