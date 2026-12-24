// Runs in the isolated preload. Only authenticated plaintext crosses the bridge.
const net = require('node:net');
const udp = require('node:dgram');
const crypto = require('node:crypto');
const PORT = 43851;
const mac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

function discover(key, destination = '255.255.255.255') {
  return new Promise((resolve, reject) => {
    const query = Buffer.concat([Buffer.from('SDW1'), crypto.randomBytes(16)]);
    const expected = mac(key, query);
    const socket = udp.createSocket('udp4');
    let finished = false;
    const timer = setTimeout(() => finish(new Error('No paired deck found')), 1800);
    function finish(error, ip) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve(ip);
    }
    socket.once('error', finish);
    socket.on('message', (data, peer) => {
      if (peer.port === PORT && data.length === expected.length &&
          crypto.timingSafeEqual(data, expected)) finish(null, peer.address);
    });
    socket.bind(0, () => {
      try {
        socket.setBroadcast(true);
        socket.send(query, PORT, destination);
      } catch (error) { finish(error); }
    });
  });
}

// Independent direction counters under a fresh key for every TCP connection.
function nonce(direction, sequence) {
  const iv = Buffer.alloc(12);
  iv[0] = direction;
  iv.writeUInt32BE(sequence, 8);
  return iv;
}

function session(socket, key, receive, lost) {
  let tx = 0, rx = 0, pending = Buffer.alloc(0);
  let lastReceived = Date.now();
  socket.setTimeout(0);
  const pulse = setInterval(() => {
    if (Date.now() - lastReceived >= 12000) return socket.destroy();
    send(Buffer.alloc(0)).catch(() => socket.destroy());
  }, 3000);
  socket.once('close', () => { clearInterval(pulse); lost(); });
  socket.on('data', chunk => {
    try {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= 2) {
        const size = pending.readUInt16BE();
        if (size > 1024) throw new Error('Oversized record');
        if (pending.length < size + 18) return;
        const cipher = crypto.createDecipheriv('aes-256-gcm', key, nonce(1, rx++));
        cipher.setAuthTag(pending.subarray(size + 2, size + 18));
        const data = Buffer.concat([cipher.update(pending.subarray(2, size + 2)), cipher.final()]);
        pending = pending.subarray(size + 18);
        lastReceived = Date.now();
        if (size) receive(new Uint8Array(data));
      }
    } catch { socket.destroy(); }
  });

  async function send(bytes) {
    const data = Buffer.from(bytes);
    for (let offset = 0; offset < data.length || offset === 0; offset += 1024) {
      const block = data.subarray(offset, offset + 1024);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce(0, tx++));
      const header = Buffer.alloc(2);
      header.writeUInt16BE(block.length);
      const frame = Buffer.concat([header, cipher.update(block), cipher.final(), cipher.getAuthTag()]);
      await new Promise((resolve, reject) => socket.write(frame, err => err ? reject(err) : resolve()));
    }
  }
  return { send, close: () => socket.destroy() };
}

async function connect(key, receive, lost, destination) {
  const ip = await discover(key, destination);
  return new Promise((resolve, reject) => {
    const socket = net.connect(PORT, ip);
    const challenge = crypto.randomBytes(16);
    socket.setNoDelay(true);
    socket.setTimeout(4000, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.once('close', () => reject(new Error('Deck disconnected')));
    socket.once('connect', () => socket.write(challenge));
    let reply = Buffer.alloc(0);
    socket.on('data', function hello(chunk) {
      reply = Buffer.concat([reply, chunk]);
      if (reply.length < 16) return;
      if (reply.length !== 16) return socket.destroy();
      socket.off('data', hello);
      const secret = mac(key, Buffer.concat([challenge, reply]));
      resolve(session(socket, secret, receive, lost));
    });
  });
}
module.exports = { connect, session, discover };
