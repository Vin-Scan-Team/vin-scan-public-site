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
