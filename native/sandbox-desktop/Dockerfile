FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
ENV DISPLAY=:99
ENV SCREEN_RESOLUTION=1440x900x24

RUN apt-get update && apt-get install -y --no-install-recommends \
    xvfb \
    fluxbox \
    x11vnc \
    novnc \
    websockify \
    wmctrl \
    xdotool \
    scrot \
    python3 \
    python3-pyatspi \
    at-spi2-core \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/phasor-sandbox
COPY entrypoint.sh /opt/phasor-sandbox/entrypoint.sh
RUN chmod +x /opt/phasor-sandbox/entrypoint.sh

EXPOSE 5900 6080
ENTRYPOINT ["/opt/phasor-sandbox/entrypoint.sh"]
