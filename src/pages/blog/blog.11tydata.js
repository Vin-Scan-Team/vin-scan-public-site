// Общие данные для заметок блога (src/pages/blog/news-DD-MM-YYYY/index.md).
// Дата берётся из имени папки, заголовок из первого `# H1`, описание из первого
// абзаца (или `summary` во front matter), обложка из файла cover.* рядом с заметкой.
// Подробности в README.md. Главная страница блога (index.njk) переопределяет layout и CSS.
const fs = require("node:fs");
const path = require("node:path");

const FOLDER_RE = /^news-(\d{2})-(\d{2})-(\d{4})/;
const COVER_RE = /^cover\.(webp|avif|png|jpe?g|gif|svg)$/i;
const SIDE_RE = /^side\.(webp|avif|png|jpe?g|gif|svg)$/i;
const DESCRIPTION_LIMIT = 200;

const isPost = (data) => /^index\.md$/.test(path.basename(data.page.inputPath));

function readBody(data) {
  const raw = fs.readFileSync(data.page.inputPath, "utf8").replace(/^\uFEFF/, "");
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
}

function parseFolder(data) {
  const folder = path.basename(path.dirname(data.page.inputPath));
  const match = FOLDER_RE.exec(folder);
  if (!match) {
    throw new Error(
      `Папка заметки "${folder}" должна называться news-DD-MM-YYYY (например, news-28-11-2026)`
    );
  }
  const [, dd, mm, yyyy] = match;
  const iso = `${yyyy}-${mm}-${dd}`;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
    throw new Error(`В имени папки "${folder}" неверная дата`);
  }
  return { iso, ru: `${dd}.${mm}.${yyyy}` };
}

function stripMarkdown(text) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function firstParagraph(body) {
  const blocks = body
    .replace(/```[\s\S]*?```/g, "")
    .split(/\r?\n\s*\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean);
  const block = blocks.find((b) => !/^(#|!\[|>|[-*+]\s|\d+\.\s|\||<)/.test(b));
  if (!block) return "";
  const text = stripMarkdown(block);
  if (text.length <= DESCRIPTION_LIMIT) return text;
  return `${text.slice(0, DESCRIPTION_LIMIT).replace(/\s+\S*$/, "")}…`;
}

function findCover(data) {
  const dir = path.dirname(data.page.inputPath);
  const file = fs.readdirSync(dir).find((name) => COVER_RE.test(name));
  return file ? `${data.page.url}${file}` : "";
}

function findSide(data) {
  const dir = path.dirname(data.page.inputPath);
  const file = fs.readdirSync(dir).find((name) => SIDE_RE.test(name));
  return file ? `${data.page.url}${file}` : "";
}

// Для не-постов (index.njk) возвращаем undefined, чтобы значения из front matter не затирались
const post = (fn) => (data) => (isPost(data) ? fn(data) : undefined);

module.exports = {
  layout: "layouts/post.njk",
  cssFiles: [
    "base.css",
    "layout/header.css",
    "blocks/page.css",
    "blocks/inner.css",
    "blocks/blog.css",
    "layout/footer.css",
    "components/cookie.css"
  ],
  jsFiles: ["header", "consent", "metrika"],
  eleventyComputed: {
    postDate: post((data) => parseFolder(data).iso),
    postDateRu: post((data) => parseFolder(data).ru),
    lastmod: post((data) => parseFolder(data).iso),
    postTitle: post((data) => {
      const match = /^#\s+(.+?)\s*#*\s*$/m.exec(readBody(data));
      if (!match) {
        throw new Error(`В ${data.page.inputPath} нет заголовка: первой строкой нужен "# Название статьи"`);
      }
      return stripMarkdown(match[1]);
    }),
    title: post((data) => `${data.postTitle} — блог Vin-Scan`),
    description: post((data) => data.summary || firstParagraph(readBody(data))),
    cover: post(findCover),
    side: post(findSide),
    ogImage: post((data) => findCover(data)),
    ogImageAlt: post((data) => data.postTitle),
    jsonld: post((data) => {
      const pageUrl = `https://vin-scan.ru${data.page.url}`;
      return JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "BlogPosting",
            "@id": `${pageUrl}#post`,
            headline: data.postTitle,
            description: data.description,
            datePublished: data.postDate,
            dateModified: data.postDate,
            inLanguage: "ru",
            mainEntityOfPage: pageUrl,
            ...(data.cover ? { image: `https://vin-scan.ru${data.cover}` } : {}),
            author: { "@id": "https://vin-scan.ru/#org" },
            publisher: { "@id": "https://vin-scan.ru/#org" }
          },
          {
            "@type": "BreadcrumbList",
            "@id": `${pageUrl}#breadcrumb`,
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Главная", item: "https://vin-scan.ru/" },
              { "@type": "ListItem", position: 2, name: "Блог", item: "https://vin-scan.ru/blog/" },
              { "@type": "ListItem", position: 3, name: data.postTitle, item: pageUrl }
            ]
          }
        ]
      }, null, 2);
    })
  }
};
