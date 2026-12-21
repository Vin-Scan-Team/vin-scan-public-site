const site = require("./src/_data/site.json");

const BASE = site.url.replace(/\/+$/, "");

const decodeEntities = (text) => String(text)
  .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
  .replace(/&nbsp;/g, " ")
  .replace(/&quot;/g, "\"")
  .replace(/&apos;|&#39;/g, "'")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&laquo;/g, "«")
  .replace(/&raquo;/g, "»")
  .replace(/&mdash;/g, "—")
  .replace(/&ndash;/g, "–")
  .replace(/&amp;/g, "&");

const textOf = (html) => decodeEntities(String(html).replace(/<[^>]*>/g, " "))
  .replace(/\s+/g, " ")
  .trim();

const absolute = (href) => {
  const value = decodeEntities(href).trim();
  if (/^https?:\/\//i.test(value)) return value;
  return `${BASE}${value.startsWith("/") ? "" : "/"}${value}`;
};

// Цепочка из видимой навигации <nav class="breadcrumbs">, если она есть на странице
function breadcrumbsFromNav(html) {
  const nav = /<nav\b[^>]*class="[^"]*\bbreadcrumbs\b[^"]*"[^>]*>([\s\S]*?)<\/nav>/i.exec(html);
  if (!nav) return null;
  const items = [...nav[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((match) => {
      const li = match[1];
      const link = /<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i.exec(li);
      const name = textOf(link ? link[2] : li);
      if (!name) return null;
      return { name, item: link ? absolute(link[1]) : "" };
    })
    .filter(Boolean);
  return items.length ? items : null;
}

// Запасной вариант для страниц без видимых хлебных крошек (юридические документы и т. п.)
function breadcrumbsFromHeading(html) {
  const heading = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const name = heading ? textOf(heading[1]) : "";
  if (!name) return null;
  return [
    { name: "Главная", item: `${BASE}/` },
    { name, item: "" }
  ];
}

module.exports = function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "src/assets/css": "css" });
  eleventyConfig.addPassthroughCopy({ "src/assets/js": "js" });
  eleventyConfig.addPassthroughCopy({ "src/assets/img": "img" });
  eleventyConfig.addPassthroughCopy({ "src/assets/docs": "docs" });
  eleventyConfig.addPassthroughCopy({ "src/assets/reestr": "reestr" });
  eleventyConfig.addPassthroughCopy({ "src/assets/robots.txt": "robots.txt" });
  eleventyConfig.addPassthroughCopy({ "src/assets/favicon.svg": "favicon.svg" });
  eleventyConfig.addPassthroughCopy({ "src/assets/favicon.ico": "favicon.ico" });
  eleventyConfig.addPassthroughCopy({ "src/assets/site.webmanifest": "site.webmanifest" });

  // Картинки заметок блога копируются рядом с их index.md
  eleventyConfig.addPassthroughCopy("src/pages/blog/**/*.{png,jpg,jpeg,webp,avif,gif,svg}");
  eleventyConfig.ignores.add("src/pages/blog/README.md");
  eleventyConfig.ignores.add("src/pages/offer/offer.md");

  // Статьи блога: свежие первыми (дата берётся из имени папки)
  eleventyConfig.addCollection("posts", (api) =>
    api
      .getFilteredByGlob("src/pages/blog/*/index.md")
      .sort((a, b) => b.data.postDate.localeCompare(a.data.postDate) || b.url.localeCompare(a.url))
  );

  // Навигационная цепочка BreadcrumbList (Schema.org) для Яндекса.
  // Строится автоматически из видимой навигации .breadcrumbs, а если её нет —
  // из <h1>. Страницы, у которых BreadcrumbList уже есть в JSON-LD, пропускаются.
  eleventyConfig.addTransform("breadcrumb-jsonld", function (content, outputPath) {
    if (!outputPath || !outputPath.endsWith(".html")) return content;
    if (/"@type"\s*:\s*"BreadcrumbList"/.test(content)) return content;

    const canonical = /<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i.exec(content)?.[1];
    if (!canonical) return content;

    const pageUrl = absolute(canonical);
    let pathname = "";
    try {
      pathname = new URL(pageUrl).pathname;
    } catch {
      return content;
    }
    if (pathname === "/") return content;

    const rawItems = breadcrumbsFromNav(content) || breadcrumbsFromHeading(content);
    if (!rawItems) return content;

    const itemListElement = rawItems.map((entry, index) => {
      const isLast = index === rawItems.length - 1;
      const item = entry.item || (isLast ? pageUrl : "");
      return {
        "@type": "ListItem",
        position: index + 1,
        name: entry.name,
        ...(item ? { item } : {})
      };
    });

    const breadcrumb = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "@id": `${pageUrl}#breadcrumb`,
      itemListElement
    }, null, 2).replace(/</g, "\\u003c");

    const snippet = `  <!-- Навигационная цепочка Schema.org -->\n  <script type="application/ld+json">\n${breadcrumb}\n  </script>\n`;
    return content.replace(/<\/head>/i, `${snippet}</head>`);
  });

  // Заголовок статьи выводится шаблоном, поэтому первый <h1> из markdown убираем
  eleventyConfig.addFilter("stripFirstH1", (html) => String(html).replace(/<h1[^>]*>[\s\S]*?<\/h1>\s*/, ""));

  return {
    dir: {
      input: "src/pages",
      includes: "../_includes",
      data: "../_data",
      output: "_site"
    },
    templateFormats: ["njk", "md", "html"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk"
  };
};
