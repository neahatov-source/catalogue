# Деплой на SprintHost через Passenger (ahatov.online)

## Структура на хостинге

```
/home/a1344318/domains/ahatov.online/
├── public_html/            статика фронтенда + .htaccess (Passenger)
└── ostrovok/               приложение Node (вне публичной папки)
    ├── app.js              стартовый файл Passenger
    ├── package.json
    ├── dist/               копия сборки (нужна серверу для /product/..., /tg)
    ├── server/             server.mjs, telegram.mjs, config.json, data/, uploads/
    ├── data/               сид каталога
    └── tmp/restart.txt     перезапуск Passenger
```

## 1. Подготовка
1. Панель SprintHost: Сайты, Веб-серверы, выбрать Node.js 22 (или выше) для ahatov.online.
2. Останови старый процесс, если запускал через nohup: `pkill -f server/server.mjs`. Иначе два экземпляра бота будут конфликтовать.
3. Удали старые `public_html` и `ostrovok` (сделай копию `ostrovok/server/data` и `ostrovok/server/uploads`, если там уже есть правки).

## 2. Загрузка
Распакуй `sprinthost-deploy.zip` в `/home/a1344318/domains/ahatov.online/`. Должны появиться `public_html` и `ostrovok` рядом.

## 3. Первый запуск (SSH)
```
cd ~/domains/ahatov.online/ostrovok
node22 -v
cat server/config.json            # проверь поля
mkdir -p tmp && touch tmp/restart.txt
```
Зависимости ставить не нужно: сервер использует только встроенные модули Node (`npm22 install` ничего не добавит).
Открой https://ahatov.online/ и https://ahatov.online/api/health (ответ `{"ok":true}`).

## 4. Перезапуск
```
touch ~/domains/ahatov.online/ostrovok/tmp/restart.txt
```
Нужен после изменения `server/*.mjs` или `config.json`. Файл `tmp/always_restart.txt` создавай только на время отладки.

## 5. Конфигурация
`server/config.json`: `adminEmail`, `adminPasswordHash`, `telegramBotToken`, `telegramAllowedUser`, `siteUrl`, `telegramWebAppUrl`. Порт (`port`) Passenger игнорирует.
Переменные окружения (необязательно, вручную через `SetEnv` в .htaccess): OSTROVOK_ADMIN_EMAIL, OSTROVOK_ADMIN_PASSWORD, OSTROVOK_TELEGRAM_TOKEN, OSTROVOK_TELEGRAM_USER, OSTROVOK_TELEGRAM_WEBAPP_URL.

## 6. Ограничения Passenger
- **Telegram-бот** работает long polling внутри процесса Node. Passenger останавливает неактивное приложение примерно через 5 минут, и бот замолкает до следующего запроса к сайту. Для постоянной работы бота нужен VPS или отдельный процесс. Сайт и админка от этого не зависят.
- **Блокировка входа** (5 неверных попыток) считается по IP. Под Passenger IP клиента серверу не виден, поэтому счётчик общий для всех. Вход после блокировки восстанавливается через 15 минут или после перезапуска.
- **WebSocket** в проекте не используется.

## 7. Обновление
- Фронтенд: `npm run build`, затем заменить файлы в `public_html/` и `ostrovok/dist/`.
- Сервер: заменить `ostrovok/server/*.mjs`, затем `touch tmp/restart.txt`.
- Не перезаписывай `ostrovok/server/data/` и `ostrovok/server/uploads/`: там живые данные.

## 8. Проблемы
- 500 сразу после загрузки: проверь версию Node в панели и логи Apache (в панели, раздел логов сайта).
- Видна заглушка хостинга: нет `public_html/index.html` или `.htaccess`.
- `/api/...` отдаёт 404 Apache: Passenger не включён директивами `.htaccess` (проверь `PassengerAppRoot`).
