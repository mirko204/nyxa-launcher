// Liste les captures (images et vidéos) trouvées dans les dossiers habituels de Windows.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const IMG = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp']);
const VID = new Set(['.mp4', '.webm', '.mkv', '.mov']);

function defaultFolders() {
  const videos = app.getPath('videos');
  const pictures = app.getPath('pictures');
  return [
    path.join(videos, 'Myrix'),
    path.join(pictures, 'Myrix'),
    path.join(videos, 'Captures'), // Xbox Game Bar
    path.join(videos, 'NVIDIA'),
    path.join(videos, 'Radeon ReLive'),
    path.join(pictures, 'Screenshots'),
  ];
}

function myrixFolders() {
  return { video: path.join(app.getPath('videos'), 'Myrix'), image: path.join(app.getPath('pictures'), 'Myrix') };
}

function scan(extraFolders = []) {
  const folders = [...new Set([...defaultFolders(), ...extraFolders])];
  const items = [];
  const walk = (dir, depth, root) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth < 2) walk(p, depth + 1, root);
        continue;
      }
      const ext = path.extname(e.name).toLowerCase();
      const type = IMG.has(ext) ? 'image' : VID.has(ext) ? 'video' : null;
      if (!type) continue;
      try {
        const st = fs.statSync(p);
        items.push({ path: p, name: e.name, type, size: st.size, time: st.mtimeMs, folder: path.basename(path.dirname(p)) });
      } catch {}
    }
  };
  for (const f of folders) walk(f, 0, f);
  items.sort((a, b) => b.time - a.time);
  return { items: items.slice(0, 600), folders };
}

module.exports = { scan, defaultFolders, myrixFolders };
