FROM ghcr.io/home-assistant/base:3.24

RUN apk add --no-cache python3 tzdata

COPY app /app
COPY server /srv

ENV HODLHAFEN_APP=/app HODLHAFEN_DATA=/data HODLHAFEN_PORT=8099
CMD ["python3", "-u", "/srv/hodlhafen.py"]

LABEL \
  org.opencontainers.image.title="Hodlhafen" \
  org.opencontainers.image.description="Bitcoin-Ruhestandsplaner für Home Assistant" \
  org.opencontainers.image.source="https://github.com/Jan2412/hodlhafen"
