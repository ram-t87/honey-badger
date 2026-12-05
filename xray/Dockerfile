FROM alpine:3.20

ARG XRAY_VERSION=26.11.9

RUN apk add --no-cache curl unzip ca-certificates \
 && curl -fsSL -o /tmp/xray.zip \
    "https://github.com/XTLS/Xray-core/releases/download/v${XRAY_VERSION}/Xray-linux-64.zip" \
 && unzip -q /tmp/xray.zip -d /usr/local/bin \
 && rm /tmp/xray.zip \
 && chmod +x /usr/local/bin/xray

ENV PORT=8080
ENV WS_PATH=/ws
ENV UUID=00000000-0000-0000-0000-000000000000

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 8080
ENTRYPOINT ["/entrypoint.sh"]
