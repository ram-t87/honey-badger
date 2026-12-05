#!/bin/sh
# Xray в режиме VLESS + WebSocket. TLS завершает прокси Render,
# поэтому внутри контейнера слушаем обычный ws://.
set -eu

PORT="${PORT:-8080}"
WS_PATH="${WS_PATH:-/ws}"
UUID="${XRAY_UUID:-${UUID:?XRAY_UUID обязателен}}"

cat > /etc/xray-server.json <<JSON
{
  "log": { "loglevel": "warning" },
  "inbounds": [
    {
      "port": ${PORT},
      "listen": "0.0.0.0",
      "protocol": "vless",
      "settings": {
        "clients": [ { "id": "${UUID}" } ],
        "decryption": "none"
      },
      "streamSettings": {
        "network": "ws",
        "wsSettings": { "path": "${WS_PATH}" }
      }
    }
  ],
  "outbounds": [ { "protocol": "freedom" } ]
}
JSON

exec /usr/local/bin/xray run -config /etc/xray-server.json
