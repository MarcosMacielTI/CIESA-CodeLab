FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        openjdk-17-jdk-headless \
        python3 \
        python3-pip \
        tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -r -u 65532 -g nogroup -d /tmp -s /usr/sbin/nologin ciesa

WORKDIR /tmp

CMD ["sleep", "infinity"]
