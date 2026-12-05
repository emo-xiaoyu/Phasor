/**
 * Generates all desktop and web icon assets from `apps/desktop/assets/icon-master.png`.
 * Run with: npx electron scripts/generate-icons.cjs
 */

const fs = require('node:fs');
const path = require('node:path');
const { app, nativeImage } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const DESKTOP_ASSETS = path.join(ROOT, 'apps', 'desktop', 'assets');
const WEB_PUBLIC = path.join(ROOT, 'apps', 'web', 'public');
const MASTER_PATH = path.join(DESKTOP_ASSETS, 'icon-master.png');

function buildIcoBuffer(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir.writeUInt8(size >= 256 ? 0 : size, 0);
    dir.writeUInt8(size >= 256 ? 0 : size, 1);
    dir.writeUInt8(0, 2);
    dir.writeUInt8(0, 3);
    dir.writeUInt16LE(1, 4);
    dir.writeUInt16LE(32, 6);
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

function wrapPngInSvg(pngBuffer, size) {
  const b64 = pngBuffer.toString('base64');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `  <image href="data:image/png;base64,${b64}" width="${size}" height="${size}" />`,
    '</svg>',
    '',
  ].join('\n');
}

app.whenReady().then(() => {
  try {
    if (!fs.existsSync(MASTER_PATH)) {
      throw new Error(`Missing master icon: ${MASTER_PATH}`);
    }

    fs.mkdirSync(DESKTOP_ASSETS, { recursive: true });
    fs.mkdirSync(WEB_PUBLIC, { recursive: true });

    const master = nativeImage.createFromPath(MASTER_PATH);
    if (master.isEmpty()) {
      throw new Error(`Failed to load master icon: ${MASTER_PATH}`);
    }

    const sizes = [16, 24, 32, 48, 64, 128, 180, 192, 256, 512];
    const pngBySize = new Map();
    for (const size of sizes) {
      const resized = master.resize({ width: size, height: size, quality: 'best' });
      pngBySize.set(size, resized.toPNG());
    }

    fs.writeFileSync(path.join(DESKTOP_ASSETS, 'icon.png'), pngBySize.get(512));
    fs.writeFileSync(path.join(DESKTOP_ASSETS, 'icon-256.png'), pngBySize.get(256));
    fs.writeFileSync(
      path.join(DESKTOP_ASSETS, 'icon.ico'),
      buildIcoBuffer([16, 24, 32, 48, 64, 128, 256].map((size) => ({ size, png: pngBySize.get(size) })))
    );
    fs.writeFileSync(
      path.join(DESKTOP_ASSETS, 'icon.svg'),
      wrapPngInSvg(pngBySize.get(512), 512),
      'utf8'
    );

    fs.writeFileSync(path.join(WEB_PUBLIC, 'icon-512.png'), pngBySize.get(512));
    fs.writeFileSync(path.join(WEB_PUBLIC, 'icon-192.png'), pngBySize.get(192));
    fs.writeFileSync(path.join(WEB_PUBLIC, 'apple-touch-icon.png'), pngBySize.get(180));
    fs.writeFileSync(path.join(WEB_PUBLIC, 'favicon.png'), pngBySize.get(64));
    fs.writeFileSync(
      path.join(WEB_PUBLIC, 'favicon.ico'),
      buildIcoBuffer([16, 32, 48].map((size) => ({ size, png: pngBySize.get(size) })))
    );
    fs.writeFileSync(
      path.join(WEB_PUBLIC, 'favicon.svg'),
      wrapPngInSvg(pngBySize.get(256), 256),
      'utf8'
    );

    console.log('Generated all desktop and web icons from icon-master.png');
    app.exit(0);
  } catch (err) {
    console.error(err);
    app.exit(1);
  }
});
