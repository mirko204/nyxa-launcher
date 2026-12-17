const test = require('node:test');
const assert = require('node:assert/strict');
const { selectPad, parseState, begin, restore } = require('../native/pad-exclusive.cjs');
const parent = 'USB\\VID_045E&PID_028E\\ABCD';
const hid = 'HID\\VID_045E&PID_028E&IG_00\\6&0123&0&0000';
const app = 'C:\\Myrix Test\\native\\sticks.exe';
const pad = {
  present: true,
  gamingDevice: true,
  deviceInstancePath: hid,
  baseContainerDeviceInstancePath: parent,
  xusbDeviceInstancePath: parent,
};
const devices = (...rows) => JSON.stringify([{ devices: rows }]);
test('only an unambiguous XInput pad is eligible, never an unrelated composite or virtual device', () => {
  assert.deepEqual(selectPad(devices(pad)), [hid, parent]);
  for (const rows of [
    [],
    [{ ...pad, present: false }],
    [{ ...pad, baseContainerDeviceInstancePath: 'ROOT\\VIGEMBUS\\0000' }],
    [pad, { ...pad, gamingDevice: false, usage: 'Keyboard' }],
    [pad, { ...pad, baseContainerDeviceInstancePath: parent + '2' }],
    [{ ...pad, deviceInstancePath: 'HID\\MOUSE', xusbDeviceInstancePath: '' }],
  ]) {
    assert.throws(() => selectPad(devices(...rows)));
  }
});
test('driver output must contain explicit mode flags and quoted paths', () => {
  const text = '--cloak-off\r\n--inv-off\r\n--app-reg "' + app + '"\r\n--dev-hide "' + hid + '"\r\n';
  assert.deepEqual(parseState(text), { on: false, inverse: false, apps: [app], hidden: [hid] });
  assert.throws(() => parseState('--cloak-off'));
  assert.throws(() => parseState(text + '--dev-hide ???'));
});
function mock() {
  const state = { on: false, inverse: false, apps: ['C:\\Other.exe'], hidden: [] };
  const io = {
    app,
    state: () => structuredClone(state),
    inventory: () => devices(pad),
    probe: () => (state.on ? 0 : 1),
    save: (record) => {
      io.record = structuredClone(record);
    },
    remove: () => {
      io.record = null;
    },
    cli: (...args) => {
      while (args.length) {
        switch (args.shift()) {
          case '--dev-hide':
            state.hidden.push(args.shift());
            break;
          case '--app-reg':
            state.apps.push(args.shift());
            break;
          case '--cloak-on':
            state.on = true;
            break;
          case '--cloak-off':
            state.on = false;
            break;
          case '--dev-unhide': {
            const v = args.shift();
            state.hidden = state.hidden.filter((x) => x !== v);
            break;
          }
          case '--app-unreg': {
            const v = args.shift();
            state.apps = state.apps.filter((x) => x !== v);
            break;
          }
          default:
            throw Error('unexpected command');
        }
      }
    },
  };
  return { state, io };
}
test('disconnect removes only our changes, preserves pre-existing exceptions', () => {
  for (const pre of [true, false]) {
    const { state, io } = mock();
    if (pre) {
      state.apps.push(app);
      state.on = true;
      state.hidden.push(parent);
      io.probe = () => (state.hidden.includes(hid) ? 0 : 1);
    }
    const orig = structuredClone(state);
    begin(io);
    assert.deepEqual(new Set(state.hidden), new Set([hid, parent]));
    assert.ok(state.on && state.apps.includes(app));
    restore(io, io.record);
    assert.deepEqual(state, orig);
    assert.equal(io.record, null);
  }
});
test('no changes with conflicting driver state or ambiguous input', () => {
  for (const setup of [
    (s) => (s.inverse = true),
    (s) => s.hidden.push('OTHER'),
    (_, io) => (io.probe = () => 3),
  ]) {
    const { state, io } = mock();
    setup(state, io);
    const orig = structuredClone(state);
    assert.throws(() => begin(io));
    assert.deepEqual(state, orig);
    assert.ok(!io.record);
  }
});
test('rollback after incomplete driver writes or a failed external probe', () => {
  const { state, io } = mock();
  const orig = structuredClone(state);
  io.probe = () => 1;
  assert.throws(() => begin(io));
  assert.ok(io.record);
  const rec = io.record;
  state.hidden.pop();
  restore(io, rec);
  restore(io, rec);
  assert.deepEqual(state, orig);
});
test('8BitDo composite receiver: hide game interfaces and verified XUSB only', () => {
  const base = 'USB\\VID_2DC8&PID_3100\\ABC';
  const usb = 'USB\\VID_2DC8&PID_3100&MI_00\\DEF';
  const rows = [0, 1, 2, 3].map((i) => ({
    present: true,
    gamingDevice: i < 2,
    baseContainerDeviceInstancePath: base,
    deviceInstancePath: 'HID\\VID_2DC8&PID_3100&MI_0' + i + (i === 2 ? '&IG_00' : '') + '\\ZZ',
  }));
  const { io, state } = mock();
  io.inventory = () => devices(...rows);
  io.interfaces = () => [[usb, base.toLowerCase()]];
  io.probe = () => (state.on ? 0 : 3);
  begin(io);
  assert.deepEqual(state.hidden, [...rows.slice(0, 3).map((r) => r.deviceInstancePath), usb]);
  restore(io, io.record);
  assert.deepEqual(state.hidden, []);
  assert.throws(() =>
    selectPad(devices(...rows, { ...rows[0], baseContainerDeviceInstancePath: base + '2' })),
  );
  assert.throws(() => selectPad(devices(...rows), () => [[usb, base + '2']], 3));
});
test('8BitDo adds only confirmed game collections under the exact receiver', () => {
  const base = 'USB\\VID_2DC8&PID_3100\\ABC';
  const extra = 'HID\\VID_2DC8&PID_3100&MI_01&COL02\\EXTRA';
  const main = {
    ...pad,
    deviceInstancePath: hid.replace('045E', '2DC8'),
    baseContainerDeviceInstancePath: base,
    xusbDeviceInstancePath: '',
  };
  const ids = selectPad(
    devices(main, { ...main, deviceInstancePath: extra, gamingDevice: false, usage: 'Vendor' }),
    () => [
      [extra, base, 'game'],
      [extra + '2', base + '2', 'game'],
      [extra + '3', base, 'keyboard'],
    ],
  );
  assert.deepEqual(ids, [main.deviceInstancePath, extra]);
});
test('one XInput, three DirectInput entries: hide readable siblings only on this dongle', () => {
  const base = 'USB\\VID_2DC8&PID_3100\\ABC';
  const h = 'HID\\VID_2DC8&PID_3100&IG_00\\FIRST';
  const extra = h.replace('IG_00', 'MI_02');
  const other = h.replace('FIRST', 'OTHER');
  const keyboard = h.replace('FIRST', 'KEYS');
  const row = {
    ...pad,
    deviceInstancePath: h,
    baseContainerDeviceInstancePath: base,
    xusbDeviceInstancePath: '',
  };
  const { io, state } = mock();
  io.inventory = () =>
    devices(row, { ...row, usage: 'Keyboard', gamingDevice: false, deviceInstancePath: keyboard });
  io.interfaces = () => [
    [extra, base, 'hid'],
    [other, base + '2', 'hid'],
    [keyboard, base, 'hid'],
  ];
  io.direct = () => (state.on ? [] : [h, extra, other, keyboard]);
  begin(io);
  assert.deepEqual(state.hidden, [h, extra]);
  restore(io, io.record);
  io.direct = () => [extra];
  assert.throws(() => begin(io), { statusCode: 14 });
  restore(io, io.record);
  assert.deepEqual(state.hidden, []);
});
