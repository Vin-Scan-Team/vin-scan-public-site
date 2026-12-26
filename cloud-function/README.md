# Приём заявок: Cloudflare Worker и Telegram

Форма на `/contacts/` отправляет заявку на Cloudflare Worker. Worker проверяет данные и пересылает их в Telegram-бот. Токены хранятся только в секретах Worker, в репозитории и на сайте их нет. Папка не входит в сборку Eleventy (входной каталог `src/pages`) и не деплоится.

## Контракт

- Запрос: `POST`, `Content-Type: text/plain;charset=UTF-8` (так браузер не делает preflight), тело — JSON-строка.
- Поля: `name`, `shop`, `city`, `contact`, `volume`, `pack`, `channel` (массив), `page`, `company_hp`.
- Ответ: `{"ok":true}` или `{"ok":false}`. Коды: 200, 400 (невалидные данные), 403 (чужой Origin), 405, 502 (ошибка Telegram).
- Валидация: `name` и `shop` от 2 символов; `contact` — телефон (не менее 11 цифр) или Telegram-ник (от 3 символов).
- `company_hp` — скрытое поле-ловушка. Если оно заполнено, Worker отвечает `{"ok":true}` и ничего не отправляет.


## Настройка (делает владелец)

### Telegram

1. В Telegram открыть `@BotFather`, команда `/newbot`, задать имя и username. Сохранить токен.
2. Открыть созданного бота и нажать Start. Без этого бот не сможет писать.
3. Узнать свой числовой `chat_id` у `@userinfobot`. Для группы: добавить бота в группу, `chat_id` будет отрицательным числом.

### Cloudflare

1. На `dash.cloudflare.com` открыть «Workers & Pages» → «Create» → «Create Worker», дать имя, «Deploy».
2. «Edit code», заменить содержимое на `cloudflare-worker.js` из этой папки, «Deploy».
3. «Settings» → «Variables and Secrets», добавить:
   - `BOT_TOKEN`, тип Secret, токен из BotFather;
   - `CHAT_ID`, тип Secret, число из шага 3 выше;
   - `ALLOWED_ORIGIN`, тип Text, `https://vin-scan.ru` (без слэша на конце и без пути).
4. После добавления переменных нажать «Deploy» ещё раз.
5. Скопировать адрес Worker (`https://<имя>.<аккаунт>.workers.dev/`) и подставить в `data-endpoint` у формы в `src/pages/contacts/index.njk`.


### Метрика

В Яндекс.Метрике (счётчик 113576256) создать цель типа «JavaScript-событие» с идентификатором `form_submit`.

## Чего не делать

- Не класть токен и `CHAT_ID` в JS, HTML, репозиторий и переписку.
- Не ставить в `CHAT_ID` токен или id бота: Telegram ответит `Forbidden: bot can't send messages to the bot`.
- Не ставить в `ALLOWED_ORIGIN` адрес со `/` на конце или с `www`, если сайт открывается без него. Origin сравнивается строго.

## Проверка

- Тестовая заявка с сайта приходит в Telegram.
- На странице остаётся одна кнопка «Отправить заявку».
- Пустая форма, короткое имя и неполный телефон отклоняются на фронте и в Worker (400).
- Заполненное `company_hp` не создаёт сообщения, но возвращает `{"ok":true}`.
- Запрос с чужим Origin получает 403.
- В Метрике срабатывает цель `form_submit`.
- Токен не виден ни в исходниках страницы, ни во вкладке Network.
