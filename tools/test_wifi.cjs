const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { session } = require('../desktop/deck-wifi');

async function testLoopback() {
  const { connect } = require('../desktop/deck-wifi');
  const { once } = require('node:events');
  const key = crypto.randomBytes(32);
  const mac = bytes => crypto.createHmac('sha256', key).update(bytes).digest();
  const udp = require('node:dgram').createSocket('udp4');
  const tcp = require('node:net').createServer();
  let peer, link;
  try {
    udp.bind(43851, '127.0.0.1');
    await once(udp, 'listening');
    udp.on('message', (query, from) => {
      assert.equal(query.subarray(0, 4).toString(), 'SDW1');
      udp.send(mac(query), from.port, from.address);
    });
    tcp.listen(43851, '127.0.0.1');
    await once(tcp, 'listening');
    const response = new EventEmitter();
    const accepted = once(tcp, 'connection');
    const opening = connect(key, data => response.emit('data', data), () => {}, '127.0.0.1');
    const result = await Promise.race([accepted, opening]);
    peer = result[0];
    const [hello] = await once(peer, 'data');
    const challenge = crypto.randomBytes(16);
    const secret = mac(Buffer.concat([hello, challenge]));
    peer.write(challenge);
    link = await opening;
    const ping = once(peer, 'data');
    await link.send(Buffer.from('PING_DECK\\n'));
    const [frame] = await ping;
    const cipher = crypto.createDecipheriv('aes-256-gcm', secret, Buffer.alloc(12));
    cipher.setAuthTag(frame.subarray(-16));
    assert.equal(Buffer.concat([cipher.update(frame.subarray(2, -16)), cipher.final()]).toString(), 'PING_DECK\\n');
    const iv = Buffer.alloc(12);
    iv[0] = 1;
    const reply = crypto.createCipheriv('aes-256-gcm', secret, iv);
    const pong = Buffer.from('PONG_DECK:Smart Deck\\n');
    const received = once(response, 'data');
    peer.write(Buffer.concat([Buffer.from([0, pong.length]), reply.update(pong), reply.final(), reply.getAuthTag()]));
    assert.deepEqual(Buffer.from((await received)[0]), pong);
  } finally {
    link?.close();
    peer?.destroy();
    tcp.close();
    udp.close();
  }
}

async function testSession() {
  const socket = new EventEmitter();
  const frames = [], received = [];
  let closed = false;
  socket.write = (data, done) => { frames.push(data); done(); };
  socket.setTimeout = () => {};
  socket.destroy = () => socket.emit('close');
  const key = crypto.randomBytes(32);
  const link = session(socket, key, data => received.push(Buffer.from(data)), () => { closed = true; });
  try {
    const file = crypto.randomBytes(4096);
    await link.send(file);
    assert.equal(frames.length, 4);
    const output = frames.map((frame, index) => {
      assert.equal(frame.readUInt16BE(), 1024);
      const iv = Buffer.alloc(12);
      iv[11] = index;
      const cipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      cipher.setAuthTag(frame.subarray(-16));
      return Buffer.concat([cipher.update(frame.subarray(2, -16)), cipher.final()]);
    });
    assert.deepEqual(Buffer.concat(output), file);

    function deckRecord(line, seq) {
      const iv = Buffer.alloc(12);
      iv[0] = 1;
      iv[11] = seq;
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      return Buffer.concat([Buffer.from([0, line.length]), cipher.update(line),
        cipher.final(), cipher.getAuthTag()]);
    }
    const response = Buffer.concat([deckRecord('', 0), deckRecord('BTN:1:2\n', 1),
      deckRecord('KNOB_RAW:54\n', 2)]);
    socket.emit('data', response.subarray(0, 1));
    socket.emit('data', response.subarray(1, 20));
    socket.emit('data', response.subarray(20));
    assert.equal(Buffer.concat(received).toString(), 'BTN:1:2\nKNOB_RAW:54\n');
    assert.equal(closed, false);
    const bad = deckRecord('BTN:2:3\n', 3);
    bad[3] ^= 1;
    socket.emit('data', bad);
    assert.equal(closed, true);
    assert.equal(received.length, 2);
  } finally { link.close(); }
}

async function testUi() {
  const controls = new Map();
  const el = name => {
    if (!controls.has(name)) controls.set(name, { value: '' });
    return controls.get(name);
  };
  let init, tick, incoming, lost, saved, written, destination;
  const storage = new Map();
  const usb = { writable: { getWriter: () => ({
    write: bytes => { written = Buffer.from(bytes).toString(); vm.runInContext('wifiReply(true)', ctx); },
    releaseLock() {}
  }) } };
  const deckNetwork = {
    paired: async () => false,
    prepare: async () => 'a'.repeat(64),
    commit: async forget => { saved = !forget; },
    open: async (receive, disconnect, ip) => { incoming = receive; lost = disconnect; destination = ip; },
    close() {}
  };
  const ctx = vm.createContext({
    window: { deckNetwork, addEventListener: (_, fn) => { init = fn; } },
    deckNetwork, el, wifiCapablePorts: new WeakSet([usb]), connectedSerialPort: usb, selectingPort: false, isUploading: false,
    setInterval: fn => { tick = fn; }, setTimeout, clearTimeout, TextEncoder,
    ReadableStream, WritableStream, Uint8Array,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    disconnectSerial: async () => { ctx.connectedSerialPort = null; },
    chooseDeckPort: async () => { ctx.connectedSerialPort = usb; },
    connectToDevice: async port => { await port.open(); ctx.connectedSerialPort = port; return true; }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../desktop/wifi-ui.js'), 'utf8'), ctx);
  await init();
  el('#wifiSsid').value = 'Deck:家';
  el('#wifiPassword').value = 'pass:word';
  el('#wifiForm').onsubmit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(saved, true);
  assert.equal(written, 'WIFI_SET:4465636b3ae5aeb6:706173733a776f7264:' + 'a'.repeat(64) + '\n');
  assert.equal(el('#wifiPassword').value, '');
  tick();
  await new Promise(resolve => setImmediate(resolve));
  const port = ctx.connectedSerialPort;
  assert.ok(port.wifi);
  const reader = port.readable.getReader();
  incoming([42]);
  assert.equal((await reader.read()).value[0], 42);
  await reader.cancel();
  port.resetReader();
  lost();
  await assert.rejects(port.readable.getReader().read(), /disconnected/);
  await el('#wifiUsb').onclick();
  assert.equal(ctx.connectedSerialPort, usb);
  tick();
  assert.equal(ctx.connectedSerialPort, usb);
  el('#wifiAddress').value = '192.168.40.300';
  await el('#wifiConnect').onclick();
  assert.equal(ctx.connectedSerialPort, usb);
  el('#wifiAddress').value = '192.168.40.76';
  await el('#wifiConnect').onclick();
  assert.equal(destination, '192.168.40.76');
  assert.equal(storage.get('deckWifiAddress'), destination);
  ctx.connectedSerialPort = null;
  destination = null;
  tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(destination, '192.168.40.76');
  await el('#wifiUsb').onclick();
  el('#wifiAddress').value = '';
  await el('#wifiConnect').onclick();
  assert.equal(destination, '');
}
module.exports = async () => { await testSession(); await testUi(); await testLoopback(); };
if (require.main === module) module.exports().then(() => console.log('Wi-Fi tests passed'));
