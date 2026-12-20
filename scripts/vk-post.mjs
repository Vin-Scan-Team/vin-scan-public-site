// Публикует новости блога в сообщество VK.
// VK_POST_ALL=1 публикует весь блог по дате от старых к новым.
// VK_POST_DIRS принимает список папок через запятую для выборочной отправки.
// Иначе публикуются только новые index.md из текущего push.
// DRY_RUN=1 показывает готовый текст и сохраняет превью фото в _site/vk-preview/.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const SITE = "https://vin-scan.ru";
const BLOG_DIR = "src/pages/blog";
const PREVIEW_DIR = "_site/vk-preview";
const FOLDER_RE = /^news-(\d{2})-(\d{2})-(\d{4})(?:-(\d+))?$/;
const SIDE_RE = /^side\.(webp|avif|png|jpe?g)$/i;
const COVER_RE = /^cover\.(webp|avif|png|jpe?g)$/i;
const API_VERSION = "5.199";
const GROUP_SCREEN_NAME = "vinscan_group";
const IMAGE_WIDTH = 1280;
const IMAGE_HEIGHT = 720;
const MAX_PARAGRAPH_CHARS = 280;
const UPLOAD_ATTEMPTS = 3;
const UPLOAD_RETRY_DELAY_MS = 2000;
const FATAL_VK_CODES = new Set([5, 15, 27]);

const token = (process.env.VK_ACCESS_TOKEN || "").trim();
const photoToken = (process.env.VK_PHOTO_ACCESS_TOKEN || "").trim();
const dryRun = process.env.DRY_RUN === "1";

const EMOJI_RULES = [
  [/стс|птс|сфотограф|фото/i, "📸"],
  [/лямбда|датчик|свеч|катушк|зажиган/i, "⚡"],
  [/масл|жидкост|смазк/i, "🛢️"],
  [/тормоз|колодк/i, "🛑"],
  [/фильтр/i, "🧰"],
  [/амортизатор|опор[аыуе]|подвеск|стойк|подшипник|втулк|рычаг|шаровая/i, "🔧"],
  [/ремн|грм|помп|сцеп|трансмисс|коробк/i, "⚙️"],
  [/шрус|гранат|трипоид|полуос|ступиц|привод/i, "🔩"],
  [/акци|подар|бесплатн|промо|seo/i, "🎁"],
  [/тариф|кошел|оплат|₽|бюджет|стоимост|цен[аыуе]|цены/i, "💰"],
  [/заказ|корзин|оформ/i, "🛒"],
  [/подключ|настрой|инструкц|api|abcp/i, "🔌"],
  [/кабинет|регистрац|профил/i, "💻"],
  [/статистик|цифр|конверси/i, "📊"],
  [/чат|бот|диалог|виджет|винни|менеджер|клиент|покупател/i, "💬"],
  [/год|поколен|двигател|мотор|автомобил|машин|vin|марк|geely|jaecoo|китайск/i, "🚗"],
  [/подбор|точн|проверк|совмест|выдач|уточн|лишн|догадк|гарант/i, "🎯"],
  [/получаете|получ[ии]|что даёт|что дает/i, "🎁"]
];

function findFolders() {
  const manual = (process.env.VK_POST_DIRS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (manual.length) return manual;

  const all = ["1", "true"].includes(process.env.VK_POST_ALL);
  if (all) {
    return fs.readdirSync(BLOG_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && FOLDER_RE.test(entry.name))
      .map((entry) => entry.name);
  }

  const before = process.env.BEFORE_SHA;
  if (!before || /^0+$/.test(before)) return [];
  const out = execFileSync("git", [
    "diff", "--name-only", "--diff-filter=A", before, "HEAD", "--", `${BLOG_DIR}/news-*/index.md`
  ], { encoding: "utf8" });
  return out.split(/\r?\n/).filter(Boolean).map((file) => path.basename(path.dirname(file)));
}

function stripInline(text) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => (/^https?:\/\//i.test(url) ? `${label} (${url})` : label))
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseBlocks(body) {
  const blocks = [];
  let paragraph = [];
  let list = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    const text = stripInline(paragraph.join(" "));
    if (text) blocks.push({ type: "paragraph", text });
    paragraph = [];
  };
  const flushList = () => {
    if (!list.length) return;
    blocks.push({ type: "list", items: list });
    list = [];
  };

  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    if (/^---+$/.test(line) || /^!\[[^\]]*\]\([^)]*\)$/.test(line)) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: "heading", text: stripInline(heading[1]) });
      continue;
    }
    const bullet = /^(?:[-*+]|\d+\.)\s+(.+)$/.exec(line);
    if (bullet) {
      flushParagraph();
      const item = stripInline(bullet[1]);
      if (item) list.push(item);
      continue;
    }
    flushList();
    paragraph.push(line.replace(/^>\s*/, ""));
  }
  flushParagraph();
  flushList();
  return blocks;
}

function parsePost(folder) {
  const file = path.join(BLOG_DIR, folder, "index.md");
  if (!fs.existsSync(file)) throw new Error(`Не найден ${file}`);
  const raw = fs.readFileSync(file, "utf8")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/^---\n[\s\S]*?\n---\n/, "");
  const title = /^#\s+(.+?)\s*#*\s*$/m.exec(raw)?.[1];
  if (!title) throw new Error(`В ${folder} нет заголовка "# ..."`);
  const body = raw.replace(/^#\s+.+(?:\r?\n|$)/, "").trim();
  return { title: stripInline(title), blocks: parseBlocks(body) };
}

function pickEmoji(text, fallback) {
  for (const [pattern, emoji] of EMOJI_RULES) {
    if (pattern.test(text)) return emoji;
  }
  return fallback;
}

function splitSentences(text) {
  return text.split(/(?<=[.!?…])\s+(?=[«"„(]?[А-ЯЁA-Z0-9])/).map((s) => s.trim()).filter(Boolean);
}

function splitParagraph(text) {
  if (text.length <= MAX_PARAGRAPH_CHARS) return [text];
  const chunks = [];
  let current = "";
  for (const sentence of splitSentences(text)) {
    if (current && current.length + 1 + sentence.length > MAX_PARAGRAPH_CHARS) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function formatMessage(post, url) {
  const parts = [`${pickEmoji(post.title, "📰")} ${post.title}`];
  for (const block of post.blocks) {
    if (block.type === "heading") {
      parts.push(`${pickEmoji(block.text, "🔹")} ${block.text}`);
    } else if (block.type === "list") {
      parts.push(block.items.map((item) => `✅ ${item}`).join("\n"));
    } else {
      parts.push(splitParagraph(block.text).join("\n\n"));
    }
  }
  parts.push(`🔗 Подробнее на сайте: ${url}`);
  return parts.join("\n\n");
}

function findImage(dir) {
  const names = fs.readdirSync(dir);
  return names.find((name) => SIDE_RE.test(name)) || names.find((name) => COVER_RE.test(name));
}

async function buildImage(file) {
  return sharp(file)
    .rotate()
    .resize(IMAGE_WIDTH, IMAGE_HEIGHT, { fit: "cover", position: "attention" })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 88 })
    .toBuffer();
}

class VkApiError extends Error {
  constructor(method, code, message) {
    super(`VK ${method} (${code}): ${message}`);
    this.code = code;
  }
}

async function api(method, params = {}, accessToken = token) {
  const form = new URLSearchParams({ ...params, access_token: accessToken, v: API_VERSION });
  const response = await fetch(`https://api.vk.com/method/${method}`, { method: "POST", body: form });
  const data = await response.json();
  if (data.error) throw new VkApiError(method, data.error.error_code, data.error.error_msg);
  return data.response;
}

async function getGroupId() {
  const configured = (process.env.VK_GROUP_ID || "").trim().replace(/^-/, "");
  if (configured) return configured;
  const attempts = [{ group_id: GROUP_SCREEN_NAME }, { group_ids: GROUP_SCREEN_NAME }];
  for (const params of attempts) {
    const result = await api("groups.getById", params);
    const group = Array.isArray(result) ? result[0] : (result?.groups?.[0] || result);
    if (group?.id) return String(group.id);
  }
  throw new Error(`VK API не вернул ID сообщества ${GROUP_SCREEN_NAME}. Задайте его вручную через VK_GROUP_ID.`);
}

async function uploadPhotoOnce(groupId, image) {
  const server = await api("photos.getWallUploadServer", { group_id: String(groupId) }, photoToken);
  const form = new FormData();
  form.set("photo", new Blob([image], { type: "image/jpeg" }), "post.jpg");
  const uploaded = await fetch(server.upload_url, { method: "POST", body: form });
  if (!uploaded.ok) throw new Error(`upload server вернул HTTP ${uploaded.status}`);
  const result = await uploaded.json();
  if (result.error) {
    throw new Error(`ошибка upload server: ${result.error.error_msg || JSON.stringify(result.error)}`);
  }
  if (!result.photo || !result.server || !result.hash) {
    throw new Error(`upload server вернул неполный ответ: ${JSON.stringify(result).slice(0, 300)}`);
  }
  const saved = await api("photos.saveWallPhoto", {
    group_id: String(groupId),
    photo: String(result.photo),
    server: String(result.server),
    hash: result.hash
  }, photoToken);
  const photo = Array.isArray(saved) ? saved[0] : (saved?.photo?.[0] || saved);
  if (!photo?.owner_id || !photo?.id) throw new Error("VK не вернул сохранённое фото стены");
  return `photo${photo.owner_id}_${photo.id}`;
}

async function uploadPhoto(groupId, image) {
  if (!photoToken) {
    throw new Error("Не задан GitHub Secret VK_PHOTO_ACCESS_TOKEN — без фото пост в VK не публикуется.");
  }
  let lastError;
  for (let attempt = 1; attempt <= UPLOAD_ATTEMPTS; attempt++) {
    try {
      return await uploadPhotoOnce(groupId, image);
    } catch (error) {
      lastError = error;
      if (error.code && FATAL_VK_CODES.has(error.code)) throw error;
      if (attempt < UPLOAD_ATTEMPTS) {
        console.warn(`Попытка ${attempt}/${UPLOAD_ATTEMPTS} загрузить фото не удалась: ${error.message}. Повторяю…`);
        await new Promise((resolve) => setTimeout(resolve, UPLOAD_RETRY_DELAY_MS * attempt));
      }
    }
  }
  throw new Error(`Не удалось загрузить фото в VK после ${UPLOAD_ATTEMPTS} попыток: ${lastError.message}`);
}

async function publish(folder, groupId) {
  const post = parsePost(folder);
  const url = `${SITE}/blog/${folder}/`;
  const message = formatMessage(post, url);
  const dir = path.join(BLOG_DIR, folder);
  const imageName = findImage(dir);
  if (!imageName) {
    throw new Error(`В папке ${folder} нет изображения (side.* или cover.*) — пост в VK без фото не публикуется.`);
  }
  const image = await buildImage(path.join(dir, imageName));
  if (dryRun) {
    fs.mkdirSync(PREVIEW_DIR, { recursive: true });
    const preview = path.join(PREVIEW_DIR, `${folder}.jpg`);
    fs.writeFileSync(preview, image);
    console.log(`--- ${folder} (фото: ${imageName}, превью: ${preview}) ---\n${message}\n`);
    return;
  }
  const attachment = await uploadPhoto(groupId, image);
  console.log(`Публикую в VK: ${folder} (${attachment})`);
  const response = await api("wall.post", {
    owner_id: `-${groupId}`,
    from_group: "1",
    message,
    attachments: attachment
  });
  console.log(`Опубликовано в VK: ${folder}, запись ${response.post_id}`);
}

const folders = [...new Set(findFolders())]
  .filter((folder) => FOLDER_RE.test(folder))
  .sort((a, b) => {
    const [, da, ma, ya, sa = "0"] = FOLDER_RE.exec(a);
    const [, db, mb, yb, sb = "0"] = FOLDER_RE.exec(b);
    return `${ya}${ma}${da}${sa.padStart(4, "0")}`.localeCompare(`${yb}${mb}${db}${sb.padStart(4, "0")}`);
  });

if (!folders.length) {
  console.log("Новых статей нет, в VK ничего не публикуем.");
  process.exit(0);
}
if (!dryRun && !token) {
  console.error("Не задан GitHub Secret VK_ACCESS_TOKEN.");
  process.exit(1);
}

let groupId = "dry-run";
if (!dryRun) {
  try {
    groupId = await getGroupId();
  } catch (error) {
    console.error(`Не удалось определить ID сообщества VK: ${error.message}`);
    process.exit(1);
  }
}
let failed = false;
for (const folder of folders) {
  try {
    await publish(folder, groupId);
  } catch (error) {
    failed = true;
    console.error(`Ошибка для ${folder}: ${error.message}`);
  }
}
process.exit(failed ? 1 : 0);
