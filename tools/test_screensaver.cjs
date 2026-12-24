const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '../desktop', file), 'utf8');
const views = {'#web-title-bar': {style:{}}, '#web-footer-bar': {style:{}}};
const sent = [];
const context = vm.createContext({
  el: selector => views[selector], cfg: { deviceSettings: {} }, connectedSerialPort: {},
  connectedFirmwareVersion: '4.3.0', firmwareIsOlder: (v, next) => v < next,
  sendSerialCommand: cmd => sent.push(cmd)
});
const screen = vm.runInContext(read('clock-faces.js') + '\n' + read('screensaver.js') + '\nscreensaver', context);
assert.equal(screen.command(), 'SET_DISPLAY:0,100,28,ffffff,000000,ffffff,ffffff');
assert.equal(screen.command({face:999,size:500,background:'bad',page:'false'}), 'SET_DISPLAY:0,140,28,ffffff,000000,ffffff,ffffff');
for (let mask = 0; mask < 32; mask++) {
  const flags = Object.fromEntries(['twelve','date','weather','title','page'].map((field, i) => [field, Boolean(mask & (1<<i))]));
  const options = {...flags, face:2, size:80, clockColor:'#123456', background:'#102030', weatherColor:'#00aabb', dateColor:'#eeaa00'};
  screen.labels(options);
  assert.equal(views['#web-title-bar'].style.visibility, flags.title ? '' : 'hidden');
  assert.equal(views['#web-footer-bar'].style.visibility, flags.page ? '' : 'hidden');
  context.cfg.deviceSettings.display = options;
  screen.sync();
  assert.equal(sent.pop(), 'SET_DISPLAY:2,80,' + mask + ',123456,102030,eeaa00,00aabb');
}
context.connectedFirmwareVersion = '4.2.0';
screen.sync();
assert.equal(sent.length, 0);
const values = [];
const ctx = new Proxy({fillText: text => values.push(text)}, {
  get: (obj, name) => obj[name] || ((...args) => args.forEach(n => assert.ok(Number.isFinite(n))))
});
const canvas = {getContext: () => ctx};
for (const hour of [0, 12, 23]) {
  context.Date = class extends Date { constructor() { super(2026, 11, 24, hour, 59); } };
  for (let face = 0; face < 6; face++) {
    values.length = 0;
    screen.preview(canvas, screen.normalise({face, twelve:true, date:true, weather:false}));
    assert.ok(values.includes(hour < 12 ? 'AM' : 'PM'));
    assert.match(values[0], /2026/);
    assert.equal(values.length, 2);
  }
}
console.log('Screensaver preview, flags and device commands passed');
