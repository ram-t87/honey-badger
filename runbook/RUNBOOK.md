# Личный выход за рубеж на бесплатном Render

Ранбук описывает, как поднять себе туннель с зарубежным выходом на бесплатном
хостинге Render. Работает там, где провайдер режет зарубежные сервисы по имени
в TLS. Схема проверена 05.12.2026, все грабли ниже стоили времени, они собраны
в разделе «Грабли» и в шагах помечены словом **важно**.

Что получится в итоге: на своём компьютере локальный SOCKS5 на `127.0.0.1:1080`,
весь трафик через него выходит из дата-центра Render за рубежом. Браузер можно
пустить через него выборочно по PAC, остальные приложения не затрагиваются.

Компоненты: сервер `Xray` с протоколом VLESS поверх WebSocket, он живёт в
Docker-контейнере на Render, клиент `Xray` на своей машине.

---

## 0. Что понадобится

- Аккаунт Render (бесплатный).
- Аккаунт на GitHub, GitLab или Bitbucket. Репозиторий должен быть публичным
  либо подключённым как провайдер, но публичный проще.
- Один раз зарубежный выход в браузере для входа в Render: расширение-впн,
  корпоративный впн, что угодно, буквально на пять минут. Почему так — в
  разделе «Грабли», пункт 1.
- Клиент `Xray` под свою ОС, ссылки в шаге 5.

Ограничения бесплатного тарифа Render, о которых надо знать заранее:

- инстанс спит после примерно 15 минут без запросов, первый запрос после сна
  поднимается 30–60 секунд и часто отдаёт ошибку;
- 100 ГБ трафика и 750 часов инстанса в месяц на всё рабочее пространство;
  при исчерпании Render останавливает все бесплатные сервисы до начала
  следующего месяца;
- 0,1 CPU и 512 МБ памяти, для туннеля хватает;
- исходящие соединения разрешены, входящий TCP и UDP — нет, поэтому WireGuard
  и OpenVPN там невозможны, а WebSocket можно.

---

## 1. Завести сервер

### 1.1. Вход в Render

**Важно.** Из России `dashboard.render.com` открывается, а `api.render.com` режется
по имени в TLS. Из-за этого вход падает с сообщением «We couldn't complete
sign-in. Browser extensions or ad blockers sometimes interfere», причём при любом
способе входа, включая GitHub и Google. Расширения и куки тут ни при чём.

Что делать: включить зарубежный выход в браузере, войти в Render, создать сервис.
После создания сервиса выход можно выключить, дальше он не нужен.

Проверить, режется ли у вас API, можно так:

```bash
curl -s -o /dev/null -w "%{http_code}\n" --max-time 10 https://api.render.com/graphql
```

`000` означает, что режут. `401` или `404` — что всё в порядке.

### 1.2. Положить файлы в репозиторий

**Важно.** Render умеет брать только GitHub, GitLab и Bitbucket. Публичный адрес
GitVerse он не принимает, форма отвечает «Invalid repository URL». Если ваш код
лежит на GitVerse, продублируйте его на GitHub.

В корне репозитория должны лежать два файла.

`Dockerfile`:

```dockerfile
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
ENV XRAY_UUID=change-me

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 8080
ENTRYPOINT ["/entrypoint.sh"]
```

`entrypoint.sh`:

```sh
#!/bin/sh
# TLS завершает прокси Render, внутри контейнера обычный ws://.
set -eu

PORT="${PORT:-8080}"
WS_PATH="${WS_PATH:-/ws}"
UUID="${XRAY_UUID:?XRAY_UUID обязателен}"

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
```

Актуальную версию Xray смотреть на странице релизов
`https://github.com/XTLS/Xray-core/releases`, имя файла для Linux —
`Xray-linux-64.zip`.

### 1.3. Создать веб-сервис

1. Render → New → Web Service.
2. Внизу формы вкладка **Public Git Repository**, вставить адрес вида
   `https://github.com/<логин>/<репозиторий>`.
3. **Важно.** Имя сервиса выбирать нейтральное, без слов `vpn`, `proxy`, `tunnel`.
   Имя попадает в поддомен, поддомен виден в TLS-рукопожатии, и фильтр по слову
   отрежет вас ровно так же, как режет `api.render.com`. Животные подходят
   отлично.
4. Runtime Render определит сам как Docker, ветка `master` или `main`.
5. Регион любой, план **Free**.
6. Переменные окружения:
   - `XRAY_UUID` — сгенерировать, например `uuidgen` или
     `python3 -c "import uuid;print(uuid.uuid4())"`;
   - `WS_PATH` — можно не задавать, по умолчанию `/ws`.
7. **Важно.** Переменную нельзя называть `UUID`: форма Render считает такое имя
   невалидным и не даёт нажать Deploy, при этом причину не показывает.
8. Deploy. Через пару минут сервис отдаст адрес вида
   `https://<имя>-xxxx.onrender.com`, где `xxxx` — четыре случайных символа.

Значение `XRAY_UUID` — единственный секрет схемы. В репозиторий его не класть.

### 1.4. Проверить, что сервис жив

```bash
curl -s -o /dev/null -w "%{http_code}\n" --max-time 60 https://<имя>-xxxx.onrender.com/
```

Любой ответ (400, 404) означает, что сервис поднялся и отвечает. Пустой ответ и
таймаут означают, что инстанс спит или сборка ещё идёт; повторите через минуту.

---

## 2. Поставить клиент

Клиент — тот же Xray, только с конфигом на выход. Скачать под свою ОС со
страницы релизов `https://github.com/XTLS/Xray-core/releases`:

| ОС | Файл |
|---|---|
| macOS, Apple Silicon | `Xray-macos-arm64-v8a.zip` |
| macOS, Intel | `Xray-macos-64.zip` |
| Linux, x86_64 | `Xray-linux-64.zip` |
| Linux, ARM64 | `Xray-linux-arm64-v8a.zip` |
| Windows, x86_64 | `Xray-windows-64.zip` |

macOS и Linux:

```bash
mkdir -p ~/xray && cd ~/xray
unzip ~/Downloads/Xray-macos-arm64-v8a.zip -d .
./xray version
```

Windows PowerShell:

```powershell
New-Item -ItemType Directory -Force $HOME\xray | Out-Null
Set-Location $HOME\xray
Expand-Archive "$HOME\Downloads\Xray-windows-64.zip" -DestinationPath . -Force
.\xray.exe version
```

### 2.1. Конфиг клиента

Сохранить рядом с бинарником как `client.json`, подставив свой адрес и свой
`XRAY_UUID`:

```json
{
  "log": { "loglevel": "warning" },
  "inbounds": [
    { "port": 1080, "listen": "127.0.0.1", "protocol": "socks", "settings": { "udp": false } }
  ],
  "outbounds": [
    {
      "protocol": "vless",
      "settings": {
        "vnext": [
          {
            "address": "<имя>-xxxx.onrender.com",
            "port": 443,
            "users": [ { "id": "<XRAY_UUID>", "encryption": "none" } ]
          }
        ]
      },
      "streamSettings": {
        "network": "ws",
        "wsSettings": { "path": "/ws" },
        "security": "tls",
        "tlsSettings": { "serverName": "<имя>-xxxx.onrender.com" }
      }
    }
  ]
}
```

Запуск:

```bash
./xray run -config client.json
```

```powershell
.\xray.exe run -config client.json
```

Окно с клиентом должно оставаться открытым, это и есть туннель. Автозапуск
настраивается штатными средствами ОС: launchd на macOS, systemd на Linux,
Планировщик заданий на Windows.

### 2.2. Проверка

```bash
curl -s --socks5-hostname 127.0.0.1:1080 https://api.ipify.org; echo
```

Адрес должен отличаться от вашего обычного. Если совпал, туннель не работает.
Сравнить с прямым запросом:

```bash
curl -s https://api.ipify.org; echo
```

Проверка на том, что раньше не открывалось:

```bash
curl -s -o /dev/null -w "%{http_code}\n" --socks5-hostname 127.0.0.1:1080 https://www.linkedin.com/
```

`200` означает, что выход работает.

---

## 3. Пустить браузер через туннель выборочно

Глобально менять прокси в системе не обязательно и не рекомендуется. Аккуратнее
держать список доменов, которые идут через туннель, а всё остальное оставить
напрямую.

### 3.1. PAC-файл

Файл `proxy.pac`, положить рядом с клиентом:

```js
var PROXY = "SOCKS5 127.0.0.1:1080; SOCKS 127.0.0.1:1080; DIRECT";

// Домены, которые идут через туннель. Список правьте под себя.
var TUNNEL = [
  "render.com",
  "linkedin.com",
  "licdn.com",
  "ashbyhq.com",
  "greenhouse.io",
  "lever.co",
  "workable.com",
  "indeed.com",
  "glassdoor.com",
  "upwork.com",
  "google.com",
  "googleapis.com",
  "gstatic.com"
];

function isPlainHostName_(host) {
  return host.indexOf(".") === -1;
}

function dnsDomainIs(host, domain) {
  return host.length >= domain.length &&
         host.substring(host.length - domain.length) === domain;
}

function FindProxyForURL(url, host) {
  host = host.toLowerCase();
  if (isPlainHostName_(host) || host === "localhost" || host === "127.0.0.1") {
    return "DIRECT";
  }
  for (var i = 0; i < TUNNEL.length; i++) {
    var d = TUNNEL[i];
    if (host === d || dnsDomainIs(host, "." + d)) {
      return PROXY;
    }
  }
  return "DIRECT";
}
```

**Важно.** Chrome не читает PAC по адресу `file://` молча, без ошибки: правило
просто не применяется, и вы думаете, что туннель не работает. PAC надо отдавать
по HTTP. Проще всего локальным сервером в той же папке:

```bash
python3 -m http.server 8099 --bind 127.0.0.1
```

Тогда адрес PAC — `http://127.0.0.1:8099/proxy.pac`. Сервер держать запущенным
вместе с клиентом.

### 3.2. Отдельный профиль Chrome

Чтобы не трогать обычный браузер, запустить второй экземпляр со своим профилем:

macOS:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --user-data-dir="$HOME/.chrome-tunnel" \
  --proxy-pac-url="http://127.0.0.1:8099/proxy.pac" \
  --no-first-run --no-default-browser-check
```

Linux:

```bash
google-chrome \
  --user-data-dir="$HOME/.chrome-tunnel" \
  --proxy-pac-url="http://127.0.0.1:8099/proxy.pac" \
  --no-first-run --no-default-browser-check
```

Windows PowerShell:

```powershell
& "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" `
  --user-data-dir="$HOME\.chrome-tunnel" `
  --proxy-pac-url="http://127.0.0.1:8099/proxy.pac" `
  --no-first-run --no-default-browser-check
```

Обычный браузер при этом продолжает работать как раньше.

### 3.3. Через настройки системы

Если нужен один браузер и один профиль, PAC прописывается в системе.

macOS: Системные настройки → Сеть → активное подключение → Подробнее → Прокси →
Автоматическая конфигурация прокси → URL `http://127.0.0.1:8099/proxy.pac`.

Windows: Параметры → Сеть и Интернет → Прокси → Использовать сценарий настройки →
`http://127.0.0.1:8099/proxy.pac`.

Linux с GNOME:

```bash
gsettings set org.gnome.system.proxy mode 'auto'
gsettings set org.gnome.system.proxy autoconfig-url 'http://127.0.0.1:8099/proxy.pac'
```

Откатить: `gsettings set org.gnome.system.proxy mode 'none'`.

---

## 4. Грабли, на которые уже наступали

1. **Вход в Render без зарубежного выхода невозможен.** Режется `api.render.com`,
   а не `dashboard.render.com`. Ошибка выглядит как проблема браузера, но это
   фильтрация по имени в TLS. Лечится одним включением впн на время создания
   сервиса.
2. **GitVerse Render не принимает.** Форма публичного репозитория отвечает
   «Invalid repository URL». Нужен GitHub, GitLab или Bitbucket.
3. **`wstunnel` на Render не работает.** Соединение устанавливается, WebSocket
   проходит, сервер открывает соединение к цели, но данные не возвращаются:
   соединение закрывается пустым. Локально тот же образ работает. Не тратьте
   время на отладку, берите `Xray`, он на том же Render данные проводит.
4. **Имя `UUID` для переменной окружения Render не принимает.** Поле
   подсвечивается как обязательное, кнопка Deploy не нажимается, причина не
   показывается. Используйте `XRAY_UUID` или любое другое имя.
5. **Не называйте сервис словами `vpn`, `proxy`, `tunnel`.** Поддомен виден в
   TLS-рукопожатии, и фильтр по слову закроет вам собственный туннель.
6. **Переименование сервиса не меняет поддомен.** Render привязывает адрес при
   создании, поэтому «переименую потом» не работает: удаляйте и создавайте
   заново.
7. **Смена пути Dockerfile в существующем сервисе подхватывается не всегда.**
   Если собрали новый образ, а сервис ведёт себя по-старому, проще создать новый
   сервис, чем чинить кэш.
8. **Chrome не читает PAC с `file://`.** Нужен HTTP-адрес, см. шаг 3.1.
9. **Бесплатный инстанс спит.** Первый запрос после простоя может занять минуту
   и завершиться ошибкой. Повторите, это норма.
10. **Одно предупреждение при старте Xray про устаревший WebSocket.** Оно
    ожидаемое, на работу не влияет.

---

## 5. Если что-то не работает

| Симптом | Причина | Что делать |
|---|---|---|
| Клиент пишет `400 Bad Request` на `/ws` | не совпадает путь или UUID | сверить `WS_PATH` и `XRAY_UUID` на сервисе и в конфиге клиента |
| `404` при заходе на адрес сервиса | сервис ещё не собран или в адресе опечатка | открыть логи деплоя на Render |
| Запрос висит и заканчивается пустым | инстанс спит | повторить через минуту |
| Туннель поднялся, но внешний адрес не изменился | клиент не запустился или порт занят | проверить, что окно клиента живо, и что `1080` не занят другой программой |
| Браузер ходит напрямую | PAC не загрузился | открыть `http://127.0.0.1:8099/proxy.pac` в браузере, убедиться, что текст отдаётся |
| Сервис перестал отвечать через сутки | сменился UUID или сборка упала | смотреть Events и логи на Render |

Логи сервиса: Render → нужный сервис → Logs. Там видно, поднялся ли `Xray`
(`Xray 26.11.9 started`) и приходят ли соединения.

---

## 6. Правила безопасности и честные ограничения

- **TLS завершается на прокси Render.** Внутри их инфраструктуры трафик идёт
  открытым текстом, а владелец платформы видит ваши соединения. Это не VPN для
  секретов: банк, почту, рабочие системы через такой туннель не гонять.
- **UUID — это единственный пароль.** Утёк — любой желающий гоняет трафик через
  ваш бесплатный лимит. Меняется сменой переменной `XRAY_UUID` на Render и
  перезапуском клиента.
- **Про правила Render.** Прямого запрета на туннель в Acceptable Use нет, но
  есть общая формулировка про обход сетевых ограничений, и аккаунт могут
  ограничить. Для постоянного использования честнее взять дешёвый зарубежный
  VPS: там та же схема ставится за десять минут и без ограничений платформы.
- Туннель не делает вас анонимным, он лишь меняет точку выхода.

---

## 7. Что подставить, если Render не подходит

Логика та же, меняется только хостинг: нужен любой, кто даёт HTTP-сервис с
поддержкой WebSocket и исходящих соединений.

- зарубежный VPS за небольшие деньги — лучший вариант, ставится `Xray` напрямую,
  без Docker и без чужих прокси;
- Fly.io, Railway — та же схема через Docker;
- Cloudflare Workers не подходит для произвольного TCP, там только HTTP.

Проверить доступность площадки из своей сети до начала работы:

```bash
curl -s -o /dev/null -w "%{http_code}\n" --max-time 8 https://<адрес-api-площадки>
```

Таймаут означает, что площадка у вас режется так же, как Render, и вход в неё
потребует того же разового зарубежного выхода.
