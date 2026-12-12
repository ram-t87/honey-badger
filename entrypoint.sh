#!/bin/sh
# Xray в режиме VLESS + WebSocket. TLS завершает прокси Render,
# поэтому внутри контейнера слушаем обычный ws://.
# Ключи: одиночный XRAY_UUID и/или список XRAY_UUIDS через запятую.
# Конфиг пишется в /tmp: процесс работает не от root.
set -eu

PORT="${PORT:-8080}"
WS_PATH="${WS_PATH:-/ws}"
CONFIG="/tmp/xray-server.json"

LIST=""
add_id() {
  case "$1" in
    ????????-????-????-????-????????????) ;;
    *) echo "ключ не похож на UUID: $1" >&2; exit 1 ;;
  esac
  case " ${LIST} " in
    *" $1 "*) return 0 ;;
  esac
  LIST="${LIST} $1"
}

if [ -n "${XRAY_UUID:-}" ]; then
  add_id "$XRAY_UUID"
fi
if [ -n "${XRAY_UUIDS:-}" ]; then
  # значения из панели часто приезжают с переводом строки и пробелами
  CLEAN="$(printf '%s' "${XRAY_UUIDS}" | tr -d '[:space:]')"
  OLD_IFS="$IFS"
  IFS=','
  for id in $CLEAN; do
    [ -n "$id" ] && add_id "$id"
  done
  IFS="$OLD_IFS"
fi

if [ -z "$LIST" ]; then
  echo "нужен XRAY_UUID или XRAY_UUIDS: без ключа контейнер не стартует" >&2
  exit 1
fi

CLIENTS=""
for id in $LIST; do
  if [ -n "$CLIENTS" ]; then CLIENTS="${CLIENTS}, "; fi
  CLIENTS="${CLIENTS}{ \"id\": \"${id}\" }"
done

cat > "$CONFIG" <<JSON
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
  "routing": {
    "rules": [
      { "type": "field", "network": "udp", "outboundTag": "block" }
    ]
  },
  "outbounds": [
    { "protocol": "freedom", "tag": "direct" },
    { "protocol": "blackhole", "tag": "block" }
  ]
}
JSON
chmod 600 "$CONFIG"

exec /usr/local/bin/xray run -config "$CONFIG"
