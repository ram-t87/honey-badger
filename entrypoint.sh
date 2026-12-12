#!/bin/sh
# Xray в режиме VLESS + WebSocket. TLS завершает прокси Render,
# поэтому внутри контейнера слушаем обычный ws://.
# Ключи: XRAY_UUIDS (несколько через запятую) или одиночный XRAY_UUID.
set -eu

PORT="${PORT:-8080}"
WS_PATH="${WS_PATH:-/ws}"

if [ -n "${XRAY_UUIDS:-}" ]; then
  RAW="$XRAY_UUIDS"
elif [ -n "${XRAY_UUID:-}" ]; then
  RAW="$XRAY_UUID"
else
  echo "нужен XRAY_UUID или XRAY_UUIDS: без ключа контейнер не стартует" >&2
  exit 1
fi

CLIENTS=""
OLD_IFS="$IFS"
IFS=', '
for id in $RAW; do
  [ -n "$id" ] || continue
  case "$id" in
    ????????-????-????-????-????????????) ;;
    *) echo "ключ не похож на UUID: ${id}" >&2; exit 1 ;;
  esac
  if [ -n "$CLIENTS" ]; then CLIENTS="${CLIENTS}, "; fi
  CLIENTS="${CLIENTS}{ \"id\": \"${id}\" }"
done
IFS="$OLD_IFS"

if [ -z "$CLIENTS" ]; then
  echo "список ключей пуст" >&2
  exit 1
fi

cat > /etc/xray-server.json <<JSON
{
  "log": { "loglevel": "warning" },
  "inbounds": [
    {
      "port": ${PORT},
      "listen": "0.0.0.0",
      "protocol": "vless",
      "settings": {
        "clients": [ ${CLIENTS} ],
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
