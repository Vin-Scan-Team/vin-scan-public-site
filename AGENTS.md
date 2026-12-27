# AGENTS.md — Vin-Scan Public Site

## Overview

**Vin-Scan** — это SaaS-сервис интеллектуального подбора автозапчастей по фото СТС/ПТС и VIN для магазинов и автосервисов на платформе ABCP. Данный репозиторий содержит **публичный одностраничный лендинг** сервиса, размещённый на [https://vin-scan.ru](https://vin-scan.ru).

Сайт выполняет исключительно презентационную функцию: рассказывает о продукте, тарифах, условиях пилота, содержит форму заявки и юридические документы. Сам сервис Vin-Scan (чат-бот, распознавание СТС, подбор деталей) работает как внешняя система и **не входит** в этот репозиторий.

---

## Tech Stack

| Технология | Назначение |
|---|---|
| **Eleventy** (v3.x) + Nunjucks | Генерация страниц и layouts в `_site/` |
| **HTML5** (plain, валидируется `html-validate`) | Разметка всех страниц |
| **CSS3** (модульные файлы, CSS-переменные, media queries) | Стилизация (чистый CSS, без препроцессоров) |
| **JavaScript** (Vanilla JS, ES2021+, IIFE-модули) | Клиентская интерактивность (без фреймворков) |
| **Yandex Object Storage** (S3-совместимое хранилище) | Хостинг статики |
| **GitHub Actions** | CI/CD: сборка, валидация HTML + деплой |
| **html-validate** (v11.16.2) | Линтер HTML (строгие правила) |
| **Node.js** (22) + npm | Сборка и проверка сайта |
| **EditorConfig** | Настройки форматирования кода |
| **Schema.org / JSON-LD** | Микроразметка для поисковиков |
| **Open Graph / Twitter Cards** | Разметка для соцсетей |
| **Яндекс.Метрика** | Веб-аналитика (счётчик с согласием на cookie) |

**Важно:** сайт собирается локально и в GitHub Actions через Eleventy; Node.js не используется в рантайме. Публикуемый каталог `_site/` генерируется командой `npm run build` и не коммитится.

---

## Project Structure

```
vin-scan-public-site/
│
├── AGENTS.md                          # Этот файл (правила для AI-агентов)
├── .rules.md                          # ★ ПЕРВОИСТОЧНИК: палитра, архитектура CSS, брейкпоинты. Сверяться при работе со стилями
├── README.md                          # Основная документация проекта
├── .editorconfig                      # Форматирование (2 пробела, UTF-8, final newline)
├── .htmlvalidate.json                 # Конфигурация валидатора HTML
├── .gitattributes / .gitignore        # Git-настройки
│
├── .github/workflows/
│   └── deploy.yml                     # Проверка EditorConfig, валидация HTML и деплой в Yandex Object Storage
│
├── package.json                       # Команды сборки и проверки
├── eleventy.config.js                 # Конфигурация Eleventy
├── src/
│   ├── pages/                         # Nunjucks/HTML-страницы и Markdown-блог
│   ├── _includes/
│   │   ├── layouts/                   # Общие layouts сайта, legal и поста
│   │   └── partials/                  # Head, header, footer, cookie
│   ├── _data/                         # Общие данные сайта и навигации
│   └── assets/                        # CSS, JS, изображения, sitemap и PWA
├── _site/                             # Результат сборки (генерируется)
├── demo/                              # Прототипы, не деплоятся
└── state/                             # Зарезервировано, не использовать
```

### Памятка по Nunjucks и работе с шаблонами

- Общие layouts находятся в `src/_includes/layouts/`: `base.njk`, `legal.njk` и `post.njk`.
- Переиспользуемые partials находятся в `src/_includes/partials/`: head, header, footer, cookie и другие общие фрагменты.
- Общие данные Eleventy загружаются из `src/_data/`: `site`, `navigation`, `clients`, `faq`, `seoPacks` и связанные JSON-файлы. В шаблонах они доступны по именам файлов/экспортов, например `site`, `navigation`, `clients`, `faq`, `seoPacks`.
- После каждой правки шаблона сначала запустите `npm.cmd run build` и проверьте сборку, затем переходите к следующим изменениям.
- Если правка не применилась дважды, не повторяйте её вслепую: перечитайте файл и найдите точный контекст вручную.
- Ограничивайте одну задачу одним файлом, если это возможно; после успешной сборки переходите к следующему файлу.

---

## Commands

### Локальный просмотр

```sh
npm run serve
```

### Сборка и валидация

```sh
npm ci
npm run build
npm run validate
```

Деплой выполняется автоматически только при push в `main` (GitHub Actions).

---

## Key Architecture & Data Flow

### Как устроен сайт

Проект представляет собой **чистый статический сайт** с единственной точкой входа — `site/`, которая синхронизируется с корнем бакета Yandex Object Storage. Все пути в HTML начинаются с `/` (например, `/css/base.css`) — это абсолютные URL, которые на проде ведут в корень сайта, а на диске соответствуют `site/css/base.css`.

**Схема подключения CSS и JS на главной странице:**

```mermaid
flowchart LR
    A[index.html] --> B[base.css]
    A --> C[header.css]
    A --> D[page.css]
    A --> E[chat-slider.css]
    A --> F[blocks.css]
    A --> G[faq.css]
    A --> H[apply.css]
    A --> I[footer.css]
    A --> J[cookie.css]
    A --> K[slider.js]
    A --> L[header.js]
    A --> M[form.js]
    A --> N[partners-marquee.js]
    A --> O[faq.js]
    A --> P[consent.js]
    A --> Q[metrika.js]
```

### Форма заявки (data flow)

```mermaid
flowchart TD
    User[Клиент заполняет форму] --> Valid{Валидация<br>на клиенте}
    Valid -->|Ошибка| ShowError[Показать ошибку]
    Valid -->|ОК| Check{data-endpoint<br>задан?}
    Check -->|Да| POST[POST text/plain JSON на Worker]
    Check -->|Нет| Config[Показать контакты для связи]
    POST -->|Успех| Reset[Сброс формы, спасибо]
    POST -->|Ошибка| ErrorMsg[Показать ошибку]
    Config --> Success[Сообщение об ошибке и резервные контакты]
    POST --> Metrika[ym reachGoal: form_submit]
```

- `data-endpoint` — если указан, заявка уходит POST-запросом на Cloudflare Worker с `Content-Type: text/plain;charset=UTF-8`; успех проверяется по `response.ok` и `{"ok":true}`. Пока адрес Worker не настроен, поле остаётся пустым и форма открывает email.
- `data-mailto` — сохранён для совместимости; после подключения Worker заявка отправляется только в Telegram.

### Яндекс.Метрика (data flow)

```mermaid
flowchart TD
    Load[Загрузка страницы] --> Check{Согласие на cookie<br>в localStorage?}
    Check -->|Да, cookie_accepted=1| Start[Загрузить metrika.js<br>через requestIdleCallback]
    Check -->|Нет| Wait[Ждать события cookie-accepted]
    Wait --> Accept[Клик «Понятно» на cookie-плашке]
    Accept --> Save[localStorage: cookie_accepted=1]
    Save --> Start
```

### Распознавание СТС и подбор деталей

> **Важно:** сам сервис Vin-Scan (распознавание СТС/ПТС, определение VIN, подбор запчастей) **не входит** в этот репозиторий. Сайт только презентует сервис и собирает заявки. Бэкенд и чат-бот находятся в других репозиториях.

На сайте описана следующая логика работы Vin-Scan (для контекста):

1. Клиент отправляет фото СТС/ПТС или текстовый запрос в чат (Telegram, MAX, виджет на сайте).
2. Vin-Scan распознаёт данные автомобиля через Yandex Vision OCR (фото не сохраняется).
3. Система определяет VIN и подбирает совместимые детали по каталогам производителей и прайс-листу магазина.
4. Менеджер проверяет результат и отправляет ответ клиенту.

---

## Code Conventions & Agent Guidelines

### HTML

- **Пути:** все URL в `href` и `src` начинаются с `/` (например, `/css/base.css`). Никогда не добавлять `site/` в пути.
- **Валидация:** запрещён атрибут `style="..."` (правило `no-inline-style: error`). Запрещён тег `<style>...</style>` в HTML (правило `no-style-tag: error`).
- **Микроразметка:** Schema.org (JSON-LD) в `<head>` для Organization, WebSite, SoftwareApplication. Навигационная цепочка `BreadcrumbList` добавляется автоматически transform-ом `breadcrumb-jsonld` из `eleventy.config.js`: из видимой навигации `<nav class="breadcrumbs">`, а если её нет — из `<h1>` (так покрыты юридические страницы). Новая страница получает разметку сама; если у страницы своя `jsonld`, `BreadcrumbList` в неё нужно включить вручную, иначе transform добавит отдельный блок.
- **Фавиконка:** общий partial `src/_includes/partials/favicon.njk` подключается в `head.njk` и `legal.njk`. Абсолютные URL через `site.url`, файлы: `favicon.ico`, `favicon.svg`, `img/icon-192.png`, `img/icon-512.png` (манифест), `img/apple-touch-icon.png` (180×180).
- **Доступность:** используйте `aria-label`, `aria-labelledby`, `aria-hidden`, `role`, `visually-hidden` для скринридеров. Skip-link в начале `<body>`.
- **Форма:** `novalidate` на форме, ручная валидация через JavaScript. Чекбоксы-чипсы со скрытым нативным `<input>`.

### CSS

- **Именование:** BEM-подобное (блок__элемент--модификатор). Примеры: `.header__logo`, `.btn--primary`, `.chat-slider__btn`, `.faq__item.is-open`.
- **Токены:** все цвета только через CSS-переменные `var(--brand-*)` из `base.css`. Исключения: цвета соцсетей (VK, Telegram), светофоры чата, `#000` в mask-image.
- **Первоисточник:** файл `.rules.md` является эталонным документом для токенов палитры, правил вёрстки, архитектуры CSS и брейкпоинтов. При любых работах со стилями агент обязан сверяться с `.rules.md` и не нарушать описанные там ограничения.
- **Порядок подключения** на главной: `base.css` → `header.css` → `page.css` → `chat-slider.css` → `blocks.css` → `faq.css` → `apply.css` → `footer.css` → `cookie.css`.
- **На внутренних страницах** (`/how/`, `/pricing/` и др.): `base.css` → `header.css` → `page.css` → [`chat-slider.css`] → `blocks.css` → [`faq.css`] → [`apply.css`] → `inner.css` → `footer.css` → `cookie.css`. В скобках файлы, которые нужны не на каждой странице.
- **Шапка и подвал** подключаются общими partials (`src/_includes/partials/header.njk` и `footer.njk`) через layout `base.njk` -- править их нужно в одном месте, по страницам дублировать не надо. Ссылки в них абсолютные, со слэшем на конце (`/how/`), якорь формы заявки вне главной пишется как `/#apply`.
- **URL страниц** всегда со слэшем на конце (`/pricing/`): бакет редиректит `/pricing` на `/pricing/`, canonical и sitemap используют вариант со слэшем.
- **На юридических страницах:** `base.css` → `legal.css` → `cookie.css`.
- **Медиа-запросы:** строго по брейкпоинтам (1180, 900, 640, 480). Без крайней необходимости новые не добавлять.
- **prefers-reduced-motion:** все анимации и переходы обнуляются при `(prefers-reduced-motion: reduce)`.
- **Адаптив:** `scroll-padding-top` настроен для липкой шапки (7.5rem десктоп, 5rem мобильный).
- **Не использовать** `!important` без крайней необходимости.

### JavaScript

- **Модульность:** каждый файл — самовызывающаяся функция `(() => { ... })()`, либо слушатель `DOMContentLoaded`.
- **Независимость модулей:** скрипты не имеют межмодульных зависимостей и глобального состояния. Каждый модуль автономен и может быть добавлен или удалён без влияния на остальные. Единственные точки связности между модулями:
  - кастомное событие `cookie-accepted` (генерируется `consent.js`, потребляется `metrika.js`);
  - глобальный объект `window.ym` (предоставляется `metrika.js`, вызывается из `form.js`).
- **Именование:** camelCase. Константы UPPER_SNAKE_CASE.
- **Работа с DOM:** `querySelector`, `querySelectorAll` — без jQuery и других библиотек.
- **Анимации:** Web Animations API (`element.animate()`) для плавных переходов. CSS-переходы для простых эффектов.
- **Доступность:** управление `aria-expanded`, `aria-label`, `aria-live`, `aria-current`. Фокус при открытии/закрытии.
- **Производительность:** `requestAnimationFrame` для scroll-событий, IntersectionObserver для видимости, пассивные слушатели.
- **Обработка ошибок:** try/catch с тихим fallback (не ломать страницу), `finally` для снятия блокировки кнопки.
- **localStorage:** чтение/запись обёрнуты в try/catch (может быть недоступно).
- Метрика: вызов `window.ym()` через глобальную функцию. Отложенная загрузка через `requestIdleCallback`. Успешная отправка формы вызывает цель `form_submit`.

### Куда добавлять новый функционал

| Что нужно сделать | Куда |
|---|---|
| Новая секция на главной | Создать CSS-файл в `site/css/blocks/` или `site/css/components/`, подключить в `<head>` index.html |
| Новый компонент (слайдер, плашка, модалка) | CSS в `site/css/components/`, JS в `site/js/` |
| Новый скрипт | `site/js/` (самовызывающаяся функция), подключить через `<script defer>` |
| Новый логотип/изображение | `site/img/` (векторы — SVG, растры — WebP/PNG) |
| Новая юридическая страница | `site/<page>/index.html`, CSS в `site/css/legal/legal.css` |
| Демо/прототип | `demo/section.html` + `demo/demo.css` (не деплоится) |
| Изменение палитры | Только в `site/css/base.css` (:root), через CSS-переменные |

### Git Conventions

- **Сообщения коммитов** писать на русском языке в повелительном / инфинитивном наклонении (например: «Добавить секцию тарифов», «Исправить отступ в подвале», «Обновить контакты в шапке»).
- **Не коммитить** служебные файлы ОС (`.DS_Store`, `Thumbs.db`) и не трогать ветки кроме целевой.
- **Форматирование** проверяется через GitHub Actions (`deploy.yml`) с помощью `editorconfig-checker` до сборки и деплоя. На `push` workflow сначала выполняет `editorconfig-checker --fix` и создаёт коммит `style: apply EditorConfig fixes`, а в Pull Request только проверяет правила и завершается с ошибкой при нарушениях.

### Ограничения и осторожность

1. **Не добавлять `site/` в пути HTML** — на проде такого пути нет.
2. **Не использовать inline-стили и `<style>`** — CI отклонит сборку.
3. **Флаг `--delete` в деплое** — удаляет из бакета всё, чего нет в `site/`. Любые файлы, загруженные вручную в бакет, нужно хранить внутри `site/` или убрать флаг.
4. **`data-endpoint` в форме пустой до настройки Worker** — заявки уходят на email. После создания Cloudflare Worker нужно указать его URL в `data-endpoint` и создать цель Метрики `form_submit`.
5. **Все изображения — WebP** (кроме логотипов SVG/PNG и аватара PNG). Ширина до 480px для партнёрских логотипов.
6. **Файлы `demo/` не деплоятся** — не размещать там критичный контент.
7. **Брейкпоинты 1180, 900, 640, 480** — строго по ним. Новые только с согласованием.
8. **favicon.svg** — иконка сайта с пинами на координатной сетке (маска). Содержит несколько `<linearGradient>`. Не менять без необходимости.
9. **Логотип разбит на две части** — `logo_header.svg` (основа) и `logo_gear.svg` (шестерня) для анимации вращения при `:hover`. Обе части обязательны в связке.
10. **Cookie-плашка и метрика** связаны: метрика загружается только после согласия (событие `cookie-accepted`). Согласие хранится в `localStorage` под ключом `cookie_accepted`.
11. **Каталог `state/` зарезервирован** под системные нужды — агенту запрещено удалять его, перемещать или сохранять туда временные файлы, логи и пользовательские данные.
