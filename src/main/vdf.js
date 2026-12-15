// Petit lecteur pour le format texte VDF de Steam (libraryfolders.vdf, appmanifest_*.acf, localconfig.vdf)
function parseVdf(text) {
  const root = {};
  const stack = [root];
  let i = 0;
  const n = text.length;

  function readString() {
    let out = '';
    i++; // guillemet ouvrant
    while (i < n && text[i] !== '"') {
      if (text[i] === '\\' && i + 1 < n) {
        const c = text[i + 1];
        out += c === 'n' ? '\n' : c === 't' ? '\t' : c;
        i += 2;
      } else {
        out += text[i++];
      }
    }
    i++; // guillemet fermant
    return out;
  }

  let key = null;
  while (i < n) {
    const c = text[i];
    if (c === '"') {
      const s = readString();
      if (key === null) key = s;
      else {
        stack[stack.length - 1][key] = s;
        key = null;
      }
    } else if (c === '{') {
      const obj = {};
      stack[stack.length - 1][key ?? ''] = obj;
      stack.push(obj);
      key = null;
      i++;
    } else if (c === '}') {
      if (stack.length > 1) stack.pop();
      i++;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i++;
    } else {
      i++;
    }
  }
  return root;
}

// Les clés VDF ne respectent pas toujours la casse : on cherche sans en tenir compte
function getCI(obj, key) {
  if (!obj) return undefined;
  const k = Object.keys(obj).find((x) => x.toLowerCase() === key.toLowerCase());
  return k === undefined ? undefined : obj[k];
}

module.exports = { parseVdf, getCI };
