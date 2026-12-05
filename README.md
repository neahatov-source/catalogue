# Островок — каталог

## Установка и запуск

1. `npm install`
2. Скопируй `server/config.example.json` в `server/config.json`, укажи `adminEmail` и `adminPassword`.
   При первом запуске сервер заменит пароль в файле на scrypt-хеш (`adminPasswordHash`).
   Вместо файла можно задать переменные окружения `OSTROVOK_ADMIN_EMAIL` и `OSTROVOK_ADMIN_PASSWORD`.
3. Разработка (API + Vite): `npm run dev`, адрес `http://localhost:5173`.
4. Продакшен: `npm run build`, затем `npm run server`, адрес `http://localhost:3001`.

Порт берётся из `config.port` или переменной `PORT`.

## Telegram-бот для добавления карточек

В `server/config.json` добавь два поля (шаблон: `server/config.example.json`):

```json
"telegramBotToken": "123456:ABC...",
"telegramAllowedUser": "your_username"
```

- `telegramBotToken`: токен от @BotFather.
- `telegramAllowedUser`: username (без @) или числовой id. Можно массивом: `["user1", 123456789]`. Сообщения от всех остальных игнорируются без ответа. Числовой id надёжнее: username можно сменить.
- Вместо файла можно задать переменные `OSTROVOK_TELEGRAM_TOKEN` и `OSTROVOK_TELEGRAM_USER`.
- Бот стартует вместе с сервером (`npm run dev` или `npm run server`), нужен исходящий доступ к `api.telegram.org`. Пока токен пуст, бот выключен.
- Управление сайтом целиком из чата (только личный чат, кнопки под сообщениями): `/menu`, `/add`, `/list`, `/find текст`, `/cats`, `/texts`, `/contacts`, `/about`, `/cancel`.
  - Товары: поиск, правка любого поля, наличие, фото, скрыть/показать, удалить.
  - Категории, тексты сайта, контакты в шапке, блок «О нас» (текст, галерея, кнопки).
  - Внешний вид (шрифты, цвета), импорт Google Sheets и резервные копии доступны только в веб-админке.

## Безопасность

- Сервер раздаёт только `dist/` и `/uploads`; `server/` и исходники недоступны по HTTP.
- Сессии: access 12 ч, refresh 30 дней, выход через `/api/logout`.
- После 5 неудачных входов IP блокируется на 15 минут.
- `server/config.json`, `server/data/`, `server/uploads/` исключены из git.
- Передача идёт по HTTP; для доступа вне локальной сети поставь HTTPS-прокси.

Подробнее про вход администратора и подключение телефона: `README_TEST_RU.md`.
