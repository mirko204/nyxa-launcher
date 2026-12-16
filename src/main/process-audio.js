const { spawn } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

function sources(list, name, chat) {
  const apps = list.filter((d) => d.kind === 'App' && Number.isInteger(d.pid) && d.pid > 0);
  const discord = (d) => /^discord(ptb|canary)?$/i.test(d.name);
  const game = apps.find((d) => d.name === name && !discord(d));
  if (!game) throw Error('Lance ton jeu et sélectionne son application dans Mon PC › Son.');
  const result = [{ key: 'recordSystemGain', pid: game.pid }];
  if (chat) {
    const voice = apps.find(discord);
    if (!voice) throw Error('Discord est absent du mélangeur. Désactive sa capture ou rejoins un salon.');
    result.push({ key: 'recordChatGain', pid: voice.pid });
  }
  return result;
}

function create({ native, send, mixer, data }) {
  const file = path.join(native, 'process-audio.exe');
  const supported =
    process.platform === 'win32' && Number(os.release().split('.')[2]) >= 20348 && fs.existsSync(file);
  let active = null;
  function stop() {
    const group = active;
    active = null;
    for (const p of group || []) p.kill();
  }
  function attach({ pid, key }, group) {
    return new Promise((resolve, reject) => {
      const p = spawn(file, [String(pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      group.add(p);
      let ready = false,
        buffer = Buffer.alloc(0),
        msg = '';
      const fail = () => {
        clearTimeout(timer);
        reject(Error('Capture par application indisponible. Vérifie la source audio.'));
        if (group === active) {
          stop();
          if (ready) send('audio:lost');
        }
      };
      const timer = setTimeout(fail, 9000);
      p.once('error', fail);
      p.once('close', fail);
      p.stderr.setEncoding('utf8');
      p.stderr.on('data', (s) => {
        msg += s;
        if (msg.includes('READY')) {
          clearTimeout(timer);
          ready = true;
          resolve();
        }
      });
      p.stdout.on('data', (chunk) => {
        if (group !== active || !ready) return;
        buffer = Buffer.concat([buffer, chunk]);
        // Preserve whole stereo frames even when the pipe splits packets.
        const bytes = buffer.length - (buffer.length % 4);
        if (bytes >= 3840) {
          send('audio:pcm', { key, bytes: buffer.subarray(0, bytes) });
          buffer = buffer.subarray(bytes);
        }
      });
    });
  }
  async function start() {
    if (!supported || active || !data.settings.recordSystem || !data.settings.recordApp)
      throw Error('Capture isolée indisponible');
    const group = (active = new Set());
    try {
      const list = sources(await mixer(), data.settings.recordApp, data.settings.recordChat);
      if (active !== group) throw Error('Capture annulée');
      await Promise.all(list.map((source) => attach(source, group)));
    } catch (e) {
      if (active === group) stop();
      throw e;
    }
  }
  return { start, stop, supported };
}
module.exports = { sources, create };
