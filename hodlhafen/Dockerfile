ARG BUILD_FROM
FROM $BUILD_FROM

RUN apk add --no-cache python3 tzdata

COPY app /app
COPY server /srv

ENV STAPEL_APP=/app STAPEL_DATA=/data STAPEL_PORT=8099
CMD ["python3", "-u", "/srv/hodlhafen.py"]
