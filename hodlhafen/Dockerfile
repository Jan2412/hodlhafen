ARG BUILD_FROM
FROM $BUILD_FROM

RUN apk add --no-cache python3 tzdata

COPY app /app
COPY server /srv

ENV HODLHAFEN_APP=/app HODLHAFEN_DATA=/data HODLHAFEN_PORT=8099
CMD ["python3", "-u", "/srv/hodlhafen.py"]
