// Публикует новые статьи блога в Telegram-канал.
// Запуск в CI после деплоя: находит добавленные в пуше src/pages/blog/news-*/index.md
// и отправляет каждую (обложка + заголовок + абзац + ссылка).
//
// Переменные окружения:
//   TELEGRAM_BOT_TOKEN  токен бота (секрет GitHub)
//   TELEGRAM_CHAT_ID    канал, например @VinScan_news (секрет или переменная GitHub)
//   BEFORE_SHA          коммит до пуша (github.event.before)
//   TELEGRAM_POST_DIRS  необязательно: имена папок через запятую для ручной отправки
//                       Чтобы заменить уже опубликованный пост, укажите номер сообщения:
//                       news-30-11-2026=123 (число из ссылки t.me/VinScan_news/123)
//   DRY_RUN=1           только показать сообщение, ничего не отправлять
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const SITE = "https://vin-scan.ru";
const BLOG_DIR = "src/pages/blog";
const FOLDER_RE = /^news-\d{2}-\d{2}-\d{4}(-\d+)?$/;
const COVER_RE = /^cover\.(webp|avif|png|jpe?g|gif|svg)$/i;
const CAPTION_LIMIT = 1024;

const token = process.env.TELEGRAM_BOT_TOKEN;
const chatId = process.env.TELEGRAM_CHAT_ID;
const dryRun = process.env.DRY_RUN === "1";

const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function findNewFolders() {
  const manual = (process.env.TELEGRAM_POST_DIRS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (manual.length) return manual;

  const before = process.env.BEFORE_SHA;
  if (!before || /^0+$/.test(before)) return [];
  const out = execFileSync(
    "git",
    ["diff", "--name-only", "--diff-filter=A", before, "HEAD", "--", `${BLOG_DIR}/news-*/index.md`],
    { encoding: "utf8" }
  );
  return out.split(/\r?\n/).filter(Boolean).map((file) => path.basename(path.dirname(file)));
}

function stripMarkdown(text) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePost(folder) {
  const raw = fs.readFileSync(path.join(BLOG_DIR, folder, "index.md"), "utf8")
    .replace(/^\uFEFF/, "")
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  const title = /^#\s+(.+?)\s*#*\s*$/m.exec(raw)?.[1];
  if (!title) throw new Error(`В ${folder} нет заголовка "# ..."`);
  const blocks = raw.split(/\r?\n\s*\r?\n/).map((b) => b.trim()).filter(Boolean);
  const lead = blocks.find((b) => !/^(#|!\[|>|[-*+]\s|\d+\.\s|\||<)/.test(b));
  return { title: stripMarkdown(title), lead: lead ? stripMarkdown(lead) : "" };
}

function buildCaption({ title, lead }, url) {
  const head = `<b>${escapeHtml(title)}</b>`;
  const tail = `\n\n<a href="${url}">Читать полностью</a>`;
  const room = CAPTION_LIMIT - head.length - tail.length - 4;
  let body = lead;
  if (escapeHtml(body).length > room) {
    body = body.slice(0, Math.max(0, room - 20)).replace(/\s+\S*$/, "") + "…";
  }
  return `${head}${body ? `\n\n${escapeHtml(body)}` : ""}${tail}`;
}

async function telegram(method, form) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", body: form });
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description}`);
}

async function editPost(form, folder, editId, caption, coverName) {
  form.set("message_id", editId);
  if (coverName) {
    const jpeg = await sharp(path.join(BLOG_DIR, folder, coverName))
      .resize({ width: 1600, withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 88 })
      .toBuffer();
    form.set("media", JSON.stringify({ type: "photo", media: "attach://photo", caption, parse_mode: "HTML" }));
    form.set("photo", new Blob([jpeg], { type: "image/jpeg" }), "cover.jpg");
    await telegram("editMessageMedia", form);
  } else {
    form.set("parse_mode", "HTML");
    form.set("text", caption);
    await telegram("editMessageText", form);
  }
  console.log(`Изменён пост ${editId}: ${folder}`);
}

async function sendPost(entry) {
  const [folder, editId] = entry.split("=");
  const post = parsePost(folder);
  const url = `${SITE}/blog/${folder}/`;
  const caption = buildCaption(post, url);
  const coverName = fs.readdirSync(path.join(BLOG_DIR, folder)).find((n) => COVER_RE.test(n));

  if (dryRun) {
    console.log(`--- ${folder} (обложка: ${coverName || "нет"}) ---\n${caption}\n`);
    return;
  }

  const form = new FormData();
  form.set("chat_id", chatId);
  form.set("parse_mode", "HTML");

  if (coverName) {
    const jpeg = await sharp(path.join(BLOG_DIR, folder, coverName))
      .resize({ width: 1600, withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 88 })
      .toBuffer();
    form.set("photo", new Blob([jpeg], { type: "image/jpeg" }), "cover.jpg");
    form.set("caption", caption);
    await telegram("sendPhoto", form);
  } else {
    form.set("text", caption);
    form.set("link_preview_options", JSON.stringify({ is_disabled: false }));
    await telegram("sendMessage", form);
  }
  console.log(`Отправлено в Telegram: ${folder}`);
}

const folders = findNewFolders().filter((f) => FOLDER_RE.test(f.split("=")[0])).sort();
if (!folders.length) {
  console.log("Новых статей нет, в Telegram ничего не отправляем.");
  process.exit(0);
}
if (!dryRun && (!token || !chatId)) {
  console.error("Не заданы TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID.");
  process.exit(1);
}

let failed = false;
for (const folder of folders) {
  try {
    await sendPost(folder);
  } catch (error) {
    failed = true;
    console.error(`Ошибка для ${folder}: ${error.message}`);
  }
}
process.exit(failed ? 1 : 0);
