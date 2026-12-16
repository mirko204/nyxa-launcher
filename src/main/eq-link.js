const fs = require('node:fs'),
  path = require('node:path');
function link(base, target, enable) {
  if (/[\r\n\0]/.test(target)) throw Error('Chemin invalide');
  const block = '\r\n# Myrix EQ\r\nInclude: ' + target + '\r\n# End Myrix EQ\r\n';
  if (enable) return base.includes(block) ? base : base + block;
  return base.replace(block, '');
}
function create({ app, dialog, win, shell, data }) {
  const eq = require('../renderer/equalizer');
  const folder = path.join(
    process.env.ProgramW6432 || process.env.ProgramFiles || 'C:\\Program Files',
    'EqualizerAPO',
  );
  const file = path.join(folder, 'config', 'config.txt');
  const target = path.join(app.getPath('userData'), 'Myrix-EQ.txt');
  function read() {
    const bytes = fs.readFileSync(file);
    const text = bytes.toString('utf8');
    if (text.includes('\0') || !Buffer.from(text).equals(bytes))
      throw Error('Encodage de configuration non pris en charge.');
    return text;
  }
  function state() {
    const installed = fs.existsSync(file);
    const linked =
      installed &&
      read()
        .split(/\r?\n/)
        .some((line) => line.trim().toLowerCase() === ('Include: ' + target).toLowerCase());
    return { installed, linked };
  }
  function write(reveal = false) {
    const s = data.settings;
    fs.writeFileSync(target, eq.exportText(eq.curve(s.eqSystem && s.eqEnabled ? s.eq : 'flat', s.eqCustom)));
    if (reveal) shell.showItemInFolder(target);
  }
  async function setup({ action } = {}) {
    if (action === 'download') return shell.openExternal('https://sourceforge.net/projects/equalizerapo/');
    if (action === 'devices') {
      const program = ['DeviceSelector.exe', 'Configurator.exe']
        .map((f) => path.join(folder, f))
        .find((f) => fs.existsSync(f));
      if (!program) throw Error('Sélecteur de périphérique introuvable.');
      const error = await shell.openPath(program);
      if (error) throw Error(error);
      return;
    }
    if (action === 'connect' || action === 'unlink') {
      const on = action === 'connect';
      const base = read(),
        next = link(base, target, on);
      if (next !== base && state().linked !== on) {
        const answer = await dialog.showMessageBox(win, {
          type: 'question',
          title: 'Égaliseur système',
          message: on ? 'Relier Myrix à Equalizer APO ?' : 'Retirer le lien Myrix ?',
          detail: 'Une copie de sauvegarde sera créée avant de modifier ' + file,
          buttons: ['Annuler', on ? 'Relier' : 'Retirer'],
          defaultId: 0,
          cancelId: 0,
        });
        if (answer.response !== 1) return state();
        if (read() !== base) throw Error('La configuration a changé. Réessaie.');
        write();
        const backup = file + '.myrix-' + Date.now() + '.bak';
        fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
        try {
          fs.writeFileSync(file, next);
        } catch (e) {
          try {
            fs.copyFileSync(backup, file);
          } catch {}
          throw Error('Accès refusé. Ajoute Myrix-EQ.txt via Include dans Equalizer APO.');
        }
      }
    }
    return state();
  }
  return { write, setup, state };
}
module.exports = { link, create };
