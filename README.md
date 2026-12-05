# Выход за рубеж на бесплатном Render

Туннель на `Xray` (VLESS поверх WebSocket) в контейнере на Render. Даёт локальный
SOCKS5 на `127.0.0.1:1080` с зарубежным выходом там, где провайдер режет зарубежные
сервисы по имени в TLS.

Всё, что нужно для повторения, — в [runbook/RUNBOOK.md](runbook/RUNBOOK.md).
Там пошаговая сборка, клиенты под macOS, Linux и Windows, PAC для браузера,
список грабель и раздел про безопасность.

Рядом лежат готовые файлы: `runbook/proxy.pac` и `runbook/client.example.json`.

Коротко, если ранбук уже читал:

1. Форк или копия этого репозитория на GitHub, GitLab или Bitbucket.
2. Render, New, Web Service, Public Git Repository, план Free.
3. Переменная `XRAY_UUID` со случайным UUID, имя сервиса нейтральное, без слов
   `vpn`, `proxy`, `tunnel`.
4. Клиент `Xray` со страницы релизов, конфиг из `runbook/client.example.json`.
5. `./xray run -config client.json`, проверка через `curl --socks5-hostname`.
