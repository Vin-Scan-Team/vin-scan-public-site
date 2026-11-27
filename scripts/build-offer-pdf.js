// Собирает PDF оферты из актуальной страницы /offer/ (с учётом print-стилей).
// Использование: npm run build:offer-pdf
// Результат: src/assets/docs/vin-scan-offer.pdf и _site/docs/vin-scan-offer.pdf (если _site есть).
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SITE_DIR = path.join(ROOT, '_site');
const PDF_NAME = 'vin-scan-offer.pdf';
const TARGETS = [
  path.join(ROOT, 'src', 'assets', 'docs'),
  path.join(SITE_DIR, 'docs'),
];
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function startServer() {
  const server = http.createServer((req, res) => {
    let urlPath = decodeURIComponent(req.url.split('?')[0]);
    if (urlPath.endsWith('/')) urlPath += 'index.html';
    const file = path.join(SITE_DIR, path.normalize(urlPath));
    if (!file.startsWith(SITE_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function main() {
  execSync('npx eleventy', { cwd: ROOT, stdio: 'inherit' });

  const puppeteer = require('puppeteer');
  const server = await startServer();
  const { port } = server.address();
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/offer/`, { waitUntil: 'networkidle0' });
    await page.emulateMediaType('print');
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '15mm', right: '15mm', bottom: '15mm', left: '15mm' },
    });
    for (const dir of TARGETS) {
      if (dir.startsWith(SITE_DIR) && !fs.existsSync(SITE_DIR)) continue;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, PDF_NAME), pdf);
      console.log(`PDF записан: ${path.relative(ROOT, path.join(dir, PDF_NAME))}`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
