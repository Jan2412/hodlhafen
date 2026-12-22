FROM ghcr.io/home-assistant/base:3.24

RUN apk add --no-cache python3 tzdata

COPY app /app
COPY server /srv

ENV STACKWISE_APP=/app STACKWISE_DATA=/data STACKWISE_PORT=8099
CMD ["python3", "-u", "/srv/stackwise.py"]

LABEL \
  org.opencontainers.image.title="Stackwise" \
  org.opencontainers.image.description="Bitcoin-Ruhestandsplaner für Home Assistant" \
  org.opencontainers.image.source="https://github.com/Jan2412/stackwise"
