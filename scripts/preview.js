// Rebuild the isolated Windows preview from an unpacked electron-builder directory.
const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '..', 'dist', 'win-unpacked');
fs.writeFileSync(path.join(root, 'resources', 'portable.txt'), 'Myrix 0.5.0');
const files = [],
  dirs = [];
function gather(sub) {
  for (const f of fs.readdirSync(path.join(root, sub), { withFileTypes: true })) {
    const name = path.join(sub, f.name);
    if (/["$]/.test(name)) throw Error('Invalid NSIS filename');
    if (f.isDirectory()) {
      gather(name);
      dirs.push(name);
    } else files.push(name);
  }
}
gather('');
const clean = (nsis, f) => nsis + ' "$INSTDIR\\' + f.replaceAll('/', '\\') + '"';
const script = [...files.map((f) => clean('Delete', f)), ...dirs.map((d) => clean('RMDir', d))].join('\n');
fs.writeFileSync(path.join(root, '..', 'clean.nsh'), script);
