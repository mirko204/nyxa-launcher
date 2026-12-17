// Separate lifetime from the UI: pipe closure (including a crashed parent)
// releases the controller. Only sticks.exe may read the physical pad.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (code) => {
  throw Object.assign(Error('Controller session ' + code), { statusCode: code });
};
const has = (list, name) => list.some((v) => v.toUpperCase() === name.toUpperCase());
const safeId = (id) =>
  typeof id === 'string' && /^(HID|USB|XUSB)\\[A-Z0-9_&.{}-]+\\[A-Z0-9_&.{}-]+$/i.test(id);
function selectPad(json, interfaces = () => [], mask = 0, direct = () => []) {
  const upper = (v) => String(v || '').toUpperCase();
  const all = JSON.parse(json)
    .flatMap((group) =>
      group.devices.map((d) => ({
        ...d,
        brand:
          /8bitdo/i.test([group.friendlyName, d.vendor, d.product].join(' ')) ||
          /^HID\\VID_2DC8&/i.test(d.deviceInstancePath),
      })),
    )
    .filter((d) => d.present);
  const pads = all.filter((d) => {
    if (!/^HID\\VID_/i.test(d.deviceInstancePath) || /keyboard|mouse|clavier|souris/i.test(d.usage))
      return false;
    const ig = /&IG_[0-9A-F]{2}/i.test(d.deviceInstancePath);
    return (
      (d.gamingDevice && (d.brand || ig || d.xusbDeviceInstancePath)) ||
      (d.brand && (ig || /^(game ?pad|joystick)$/i.test(d.usage)))
    );
  });
  const base = upper(pads[0]?.baseContainerDeviceInstancePath);
  const branded = pads.some((d) => d.brand);
  if (
    !safeId(base) ||
    !/^USB\\VID_/i.test(base) ||
    pads.some((d) => upper(d.baseContainerDeviceInstancePath) !== base)
  )
    fail(12);
  const mixed = all.some((d) => upper(d.baseContainerDeviceInstancePath) === base && !pads.includes(d));
  if (mixed && !branded) fail(12);
  const ids = pads.map((d) => d.deviceInstancePath);
  // On composite receivers never cloak the entire parent or accessory interfaces.
  const nodes = branded ? interfaces() : [];
  const readable = branded ? direct() : [];
  const accessory = all
    .filter((d) => /keyboard|mouse|clavier|souris/i.test(d.usage))
    .map((d) => upper(d.deviceInstancePath));
  for (const [id, parent, kind] of nodes) {
    if (
      (kind === 'game' || (kind === 'hid' && has(readable, id))) &&
      !accessory.includes(upper(id)) &&
      upper(parent) === base &&
      /^HID\\VID_/i.test(id)
    )
      ids.push(id);
  }
  const children = branded
    ? nodes
        .filter(([id, parent]) => upper(parent) === base && /^USB\\VID_[^\\]+&MI_[0-9A-F]{2}\\/i.test(id))
        .map(([id]) => id)
    : [];
  if (mask & (mask - 1) && (!branded || !children.length || pads.length < 2)) fail(12);
  if (!mixed && !children.length) ids.push(base);
  ids.push(...children);
  for (const d of pads) {
    const id = d.xusbDeviceInstancePath;
    if (id && ((!mixed && !children.length) || /^XUSB\\/i.test(id))) ids.push(id);
  }
  if (!ids.every(safeId)) fail(12);
  return [...new Set(ids.map(upper))];
}
function parseState(text) {
  const out = { on: null, inverse: null, apps: [], hidden: [] };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^--(app-reg|dev-hide) "([^"]*)"$/.exec(line);
    if (match) out[match[1] === 'app-reg' ? 'apps' : 'hidden'].push(match[2]);
    else if (/^--cloak-(on|off)$/.test(line)) out.on = line === '--cloak-on';
    else if (/^--inv-(on|off)$/.test(line)) out.inverse = line === '--inv-on';
    else fail(11);
  }
  if (out.on === null || out.inverse === null) fail(11);
  return out;
}
function begin(io) {
  const before = io.state();
  if (before.inverse || (!before.on && before.hidden.length)) fail(13);
  const mask = io.probe();
  const ids = selectPad(io.inventory(), io.interfaces, mask, io.direct);
  io.physicalIds = ids;
  if (!mask && !(before.on && ids.some((id) => has(before.hidden, id)))) fail(2);
  const record = {
    ids: ids.filter((id) => !has(before.hidden, id)),
    add: !has(before.apps, io.app),
    enable: !before.on,
  };
  io.save(record);
  const args = [
    ...(record.add ? ['--app-reg', io.app] : []),
    ...record.ids.flatMap((id) => ['--dev-hide', id]),
    ...(record.enable ? ['--cloak-on'] : []),
  ];
  if (args.length) io.cli(...args);
  const after = io.state();
  if (!after.on || after.inverse || !has(after.apps, io.app) || !ids.every((id) => has(after.hidden, id)))
    fail(11);
  if (!isolated(io)) fail(14);
}
function isolated(io) {
  return io.probe() === 0 && !(io.direct?.() || []).some((id) => has(io.physicalIds, id));
}
function restore(io, record) {
  if (!record) return;
  if (
    !Array.isArray(record.ids) ||
    !record.ids.every(safeId) ||
    typeof record.enable !== 'boolean' ||
    typeof record.add !== 'boolean'
  )
    fail(15);
  const state = io.state();
  const added = record.ids.filter((id) => has(state.hidden, id));
  const other = state.hidden.some((id) => !has(record.ids, id));
  const disable = record.enable && !other;
  const args = [
    ...added.flatMap((id) => ['--dev-unhide', id]),
    ...(disable && state.on ? ['--cloak-off'] : []),
    ...(record.add && has(state.apps, io.app) ? ['--app-unreg', io.app] : []),
  ];
  if (args.length) io.cli(...args);
  const check = io.state();
  if (
    record.ids.some((id) => has(check.hidden, id)) ||
    (disable && check.on) ||
    (record.add && has(check.apps, io.app))
  )
    fail(15);
  io.remove();
}

function windows(journal) {
  const root = path.join(
    process.env.ProgramW6432 || process.env.ProgramFiles,
    'Nefarius Software Solutions',
    'HidHide',
  );
  const exe = ['', 'x64'].map((d) => path.join(root, d, 'HidHideCLI.exe')).find((f) => fs.existsSync(f));
  if (!exe) fail(10);
  const app = path.join(__dirname, 'sticks.exe');
  const probeExe = path.join(__dirname, 'pad-check.exe');
  const run = (file, args) => {
    const data = execFileSync(file, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 4500,
      maxBuffer: 8388608,
    });
    return data
      .toString(data[1] === 0 || data[0] === 255 ? 'utf16le' : 'utf8')
      .replace(/^\uFEFF/, '')
      .trim();
  };
  const cli = (...args) => run(exe, args);
  return {
    app,
    cli,
    state: () => parseState(cli('--cloak-state', '--inv-state', '--dev-list', '--app-list')),
    inventory: () => cli('--dev-all'),
    interfaces: () =>
      run(app, ['--interfaces'])
        .split(/\r?\n/)
        .map((line) => line.split('\t')),
    direct: () => run(probeExe, ['--direct']).split(/\r?\n/).filter(safeId),
    probe: (allowed = false) => {
      const result = run(allowed ? app : probeExe, ['--probe']);
      if (!/^(?:\d|1[0-5])$/.test(result)) fail(11);
      return Number(result);
    },
    save: (record) => fs.writeFileSync(journal, JSON.stringify(record), { flag: 'wx', flush: true }),
    remove: () => fs.unlinkSync(journal),
  };
}
module.exports = { begin, restore, selectPad, parseState, alreadyHidden };

// With the physical controller hidden from the independent probe, the only
// new XInput device after the first verified report must be our virtual pad.
async function session(io, cancel, send, onStop, connect) {
  const child = spawn(io.app, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let done = false,
    verified = false,
    reason,
    killTimer;
  const closed = new Promise((resolve) => {
    child.once('error', () => resolve(11));
    child.once('close', (code) => resolve(code ?? 11));
  });
  const stop = () => {
    if (done) return;
    done = true;
    child.stdin.end('stop\n');
    killTimer = setTimeout(() => child.kill(), 1000);
  };
  child.stdin.on('error', () => {});
  onStop(stop);
  if (!cancel()) {
    connect(child.stdin);
    require('node:readline')
      .createInterface({ input: child.stdout })
      .on('line', (line) => {
        if (done) return;
        if (!verified && /^\d+ \d+ \d+ /.test(line)) {
          try {
            const slot = Number(line.split(' ')[1]);
            // Compare the actual XInput slot, not only the number of devices.
            if (slot > 3 || io.probe() !== 1 << slot || io.direct().some((id) => has(io.physicalIds, id)))
              fail(14);
            verified = true;
            send('exclusive');
          } catch {
            reason = 14;
            stop();
            return;
          }
        }
        send(line);
      });
  } else stop();
  const code = await closed;
  clearTimeout(killTimer);

  return reason || code;
}
// An older remapper may have already hidden this receiver. In that case
// the unregistered probe sees zero even with the pad plugged in.
function alreadyHidden(io, state) {
  if (!state.on || !state.hidden.length) return false;
  try {
    return selectPad(io.inventory()).some((id) => has(state.hidden, id));
  } catch (e) {
    if (e.statusCode === 12) return false;
    throw e;
  }
}
async function waitInput(io, cancel, send, onStop) {
  if (io.probe()) return;
  const state = io.state();
  if (state.inverse || (!state.on && state.hidden.length)) fail(13);
  if (alreadyHidden(io, state)) return;
  send('phase waiting');
  const watcher = spawn(io.app, ['--wait'], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
  watcher.stdin.on('error', () => {});
  const stop = () => watcher.stdin.end('stop\n');
  onStop(stop);
  let timer,
    hidden = false;
  if (state.on && state.hidden.length) {
    timer = setInterval(() => {
      try {
        if (alreadyHidden(io, state)) {
          hidden = true;
          clearInterval(timer);
          stop();
        }
      } catch {
        /* keep listening for XInput */
      }
    }, 10000);
  }
  const code = await new Promise((resolve) => {
    watcher.once('error', () => resolve(11));
    watcher.once('close', (code) => resolve(code ?? 11));
    if (cancel()) stop();
  });
  clearInterval(timer);
  onStop(null);
  if (cancel()) return;
  if (code && !hidden) fail(11);
  send('phase hide');
  // Give Windows a moment to finish adding the HID children.
  await wait(350);
}

async function run() {
  const [, , journal, mode] = process.argv;
  let io,
    stopped = false,
    stopChild,
    code = 0,
    owned = false;
  const stop = () => {
    stopped = true;
    stopChild?.();
  };
  const send = (line) => {
    if (!stopped) process.stdout.write(line + '\n');
  };
  process.stdout.on('error', stop);
  process.stdin.on('error', stop).on('end', stop).on('close', stop);
  let sink, config;
  require('node:readline')
    .createInterface({ input: process.stdin })
    .on('line', (line) => {
      if (line === 'stop') return stop();
      config = line + '\n';
      if (!stopped) sink?.write(config);
    });
  const connect = (stream) => {
    sink = stream;
    if (config) stream.write(config);
  };
  const undo = async () => {
    for (let i = 0; i < 3; i++) {
      try {
        if (fs.existsSync(journal)) restore(io, JSON.parse(fs.readFileSync(journal, 'utf8')));
        return true;
      } catch {
        await wait(250);
      }
    }
    return false;
  };
  try {
    send('phase hide');
    io = windows(journal);
    if (fs.existsSync(journal)) {
      if (mode !== 'recover' || !(await undo())) fail(15);
    }
    if (mode === 'recover') return 0;
    if (mode === 'auto') {
      await waitInput(
        io,
        () => stopped,
        send,
        (fn) => {
          stopChild = fn;
        },
      );
      if (stopped) return 0;
    }
    const save = io.save;
    io.save = (record) => {
      save(record);
      owned = true;
    };
    try {
      begin(io);
    } catch (e) {
      if (e.statusCode !== 14) throw e;
      send('phase reconnect');
      const until = Date.now() + 20000;
      let ready = false;
      while (!stopped && Date.now() < until) {
        await wait(750);
        if (isolated(io) && io.probe(true) !== 0) {
          ready = true;
          break;
        }
      }
      if (!ready) fail(14);
    }
    if (!stopped)
      code = await session(
        io,
        () => stopped,
        send,
        (fn) => {
          stopChild = fn;
        },
        connect,
      );
  } catch (e) {
    code = e.statusCode || 11;
  } finally {
    if (owned && !(await undo())) code = 15;
  }
  return code;
}
if (require.main === module)
  run().then(
    (code) => process.exit(code),
    () => process.exit(15),
  );
