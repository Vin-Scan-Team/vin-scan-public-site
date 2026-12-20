// Публикует новости блога в сообщество VK.
// VK_POST_ALL=1 публикует весь блог по дате от старых к новым.
// VK_POST_DIRS принимает список папок через запятую для выборочной отправки.
// Иначе публикуются только новые index.md из текущего push.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const SITE = "https://vin-scan.ru";
const BLOG_DIR = "src/pages/blog";
const FOLDER_RE = /^news-(\d{2})-(\d{2})-(\d{4})(?:-(\d+))?$/;
const COVER_RE = /^cover\.(webp|avif|png|jpe?g)$/i;
const API_VERSION = "5.199";
const token = (process.env.VK_ACCESS_TOKEN || "").trim();
const photoToken = (process.env.VK_PHOTO_ACCESS_TOKEN || "").trim();
const GROUP_SCREEN_NAME = "vinscan_group";
const dryRun = process.env.DRY_RUN === "1";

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

function absoluteUrl(url) {
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/")) return `${SITE}${url}`;
  return url;
}

function stripMarkdown(text) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => `${label} — ${absoluteUrl(url)}`)
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/^\s*\d+\.\s+/gm, "• ")
    .replace(/[*_`~]/g, "")
    .replace(/^---\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parsePost(folder) {
  const file = path.join(BLOG_DIR, folder, "index.md");
  if (!fs.existsSync(file)) throw new Error(`Не найден ${file}`);
  const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "");
  const title = /^#\s+(.+?)\s*#*\s*$/m.exec(raw)?.[1];
  if (!title) throw new Error(`В ${folder} нет заголовка "# ..."`);
  const body = raw.replace(/^#\s+.+(?:\r?\n|$)/, "").trim();
  return { title: stripMarkdown(title), body: stripMarkdown(body) };
}

async function api(method, params = {}, accessToken = token) {
  const form = new URLSearchParams({ ...params, access_token: accessToken, v: API_VERSION });
  const response = await fetch(`https://api.vk.com/method/${method}`, { method: "POST", body: form });
  const data = await response.json();
  if (data.error) throw new Error(`VK ${method} (${data.error.error_code}): ${data.error.error_msg}`);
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

async function uploadCover(groupId, file) {
  if (!photoToken) return undefined;
  const server = await api("photos.getWallUploadServer", { group_id: String(groupId) }, photoToken);
  const image = await sharp(file).resize({ width: 1600, withoutEnlargement: true })
    .flatten({ background: "#ffffff" }).jpeg({ quality: 88 }).toBuffer();
  const form = new FormData();
  form.set("photo", new Blob([image], { type: "image/jpeg" }), "cover.jpg");
  const uploaded = await fetch(server.upload_url, { method: "POST", body: form });
  if (!uploaded.ok) throw new Error(`Не удалось загрузить обложку в VK: HTTP ${uploaded.status}`);
  const result = await uploaded.json();
  if (result.error) throw new Error(`Ошибка загрузки обложки в VK: ${result.error.error_msg || JSON.stringify(result.error)}`);
  const saved = await api("photos.saveWallPhoto", {
    group_id: String(groupId),
    photo: String(result.photo),
    server: String(result.server),
    hash: result.hash
  }, photoToken);
  const photo = saved[0];
  if (!photo?.owner_id || !photo?.id) throw new Error("VK не вернул сохранённое фото стены");
  return `photo${photo.owner_id}_${photo.id}`;
}

async function publish(folder, groupId) {
  const post = parsePost(folder);
  const url = `${SITE}/blog/${folder}/`;
  const message = `${post.title}\n\n${post.body}\n\nПодробнее на сайте: ${url}`;
  const dir = path.join(BLOG_DIR, folder);
  const cover = fs.readdirSync(dir).find((name) => COVER_RE.test(name));
  if (dryRun) {
    console.log(`--- ${folder} (обложка: ${cover || "нет"}) ---\n${message}\n`);
    return;
  }
  const attachment = cover ? await uploadCover(groupId, path.join(dir, cover)) : undefined;
  if (cover && !photoToken) console.log(`VK_PHOTO_ACCESS_TOKEN не задан: ${folder} будет опубликована без загруженной обложки.`);
  console.log(`Публикую в VK: ${folder}${attachment ? ` (${attachment})` : ""}`);
  const response = await api("wall.post", {
    owner_id: `-${groupId}`,
    from_group: "1",
    message,
    ...(attachment ? { attachments: attachment } : {})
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
