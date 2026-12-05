const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, nativeImage } = require('electron');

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

app.whenReady().then(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const svgPath = path.join(rootDir, 'apps/desktop/assets/icon.svg');
  const desktopAssets = path.join(rootDir, 'apps/desktop/assets');
  const webPublic = path.join(rootDir, 'apps/web/public');
  fs.mkdirSync(desktopAssets, { recursive: true });
  fs.mkdirSync(webPublic, { recursive: true });

  const svgContent = fs.readFileSync(svgPath, 'utf8');
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;width:512px;height:512px;">
    <img id="img" src="data:image/svg+xml;base64,${Buffer.from(svgContent, 'utf8').toString('base64')}" style="display:block;width:512px;height:512px;" />
  </body></html>`;

  const win = new BrowserWindow({
    width: 512,
    height: 512,
    useContentSize: true,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: false }
  });

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((r) => setTimeout(r, 250));

  let baseImg = await win.webContents.capturePage();
  if (baseImg.isEmpty() || baseImg.getSize().width === 0) {
    const dataUrl = await win.webContents.executeJavaScript(`
      new Promise((resolve, reject) => {
        const img = document.getElementById('img');
        const c = document.createElement('canvas');
        c.width = 512; c.height = 512;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 512, 512);
        resolve(c.toDataURL('image/png'));
      });
    `);
    baseImg = nativeImage.createFromDataURL(dataUrl);
  }

  const png512 = baseImg.resize({ width: 512, height: 512, quality: 'best' }).toPNG();
  const png256 = baseImg.resize({ width: 256, height: 256, quality: 'best' }).toPNG();
  const png192 = baseImg.resize({ width: 192, height: 192, quality: 'best' }).toPNG();
  const png180 = baseImg.resize({ width: 180, height: 180, quality: 'best' }).toPNG();

  fs.writeFileSync(path.join(desktopAssets, 'icon.png'), png512);
  fs.writeFileSync(path.join(desktopAssets, 'icon-256.png'), png256);
  fs.writeFileSync(path.join(webPublic, 'icon-512.png'), png512);
  fs.writeFileSync(path.join(webPublic, 'icon-192.png'), png192);
  fs.writeFileSync(path.join(webPublic, 'apple-touch-icon.png'), png180);

  const icoDesktopEntries = [16, 32, 48, 64, 128, 256].map((size) => ({
    size,
    png: baseImg.resize({ width: size, height: size, quality: 'best' }).toPNG()
  }));
  fs.writeFileSync(path.join(desktopAssets, 'icon.ico'), buildIcoBuffer(icoDesktopEntries));

  const icoWebEntries = [16, 32, 48].map((size) => ({
    size,
    png: baseImg.resize({ width: size, height: size, quality: 'best' }).toPNG()
  }));
  fs.writeFileSync(path.join(webPublic, 'favicon.ico'), buildIcoBuffer(icoWebEntries));

  console.log('Generated Phasor icons successfully.');
  win.destroy();
  app.quit();
});
