// Adapt the authenticated byte stream to the same reader/writer contract as Web Serial.
class WifiDeckPort {
  wifi = true;
  constructor(address) { this.address = address; }
  resetReader() {
    this.readable = new ReadableStream({
      start: controller => { this.controller = controller; },
      cancel: () => { this.controller = null; }
    });
  }
  async open() {
    this.resetReader();
    this.writable = new WritableStream({ write: data => deckNetwork.send(data) });
    await deckNetwork.open(
      data => this.controller?.enqueue(new Uint8Array(data)),
      () => this.controller?.error(new Error('Wi-Fi disconnected')),
      this.address
    );
  }
  async close() {
    this.controller = null;
    this.readable = this.writable = null;
    deckNetwork.close();
  }
}

let wifiPaused = false;
let wifiReply;
window.addEventListener('DOMContentLoaded', async () => {
  const panel = el('#wifiPanel'), status = el('#wifiStatus');
  if (!window.deckNetwork) {
    el('#wifiButton').hidden = true;
    return;
  }
  let paired = false, pairing = false;
  const address = el('#wifiAddress');
  const addressKey = 'deckWifiAddress';
  let target = localStorage.getItem(addressKey) || '';
  address.value = target;
  const usb = () => connectedSerialPort && !connectedSerialPort.wifi;
  const capable = () => usb() && wifiCapablePorts.has(connectedSerialPort);
  function refresh() {
    el('#wifiPair').disabled = pairing || !capable() || isUploading;
    el('#wifiForget').disabled = pairing || !capable() || isUploading;
    el('#wifiConnect').disabled = selectingPort || pairing || !paired || isUploading || !!connectedSerialPort?.wifi;
    el('#wifiUsb').disabled = selectingPort || pairing || !!usb() || isUploading;
  }
  function describe() {
    refresh();
    status.textContent = connectedSerialPort?.wifi ? 'Connected over Wi-Fi.' :
      usb() && !capable() ? 'Install the Wi-Fi firmware for JC8048W550 over USB, then reconnect.' :
      usb() ? 'USB connected. Pairing replaces any previous pairing.' :
      paired ? 'Paired. Connect over Wi-Fi or select a USB port.' : 'Select Use USB to get started.';
  }
  el('#wifiButton').onclick = () => { describe(); panel.showModal(); };
  panel.onclose = () => { el('#wifiPassword').value = ''; address.value = target; };
  async function search(manual = false) {
    if (!paired || pairing || selectingPort || isUploading || wifiPaused || connectedSerialPort) return;
    if (!manual && address.value.trim() !== target) return;
    selectingPort = true;
    if (manual) status.textContent = 'Looking for your deck…';
    el('#wifiUsb').disabled = true;
    el('#wifiConnect').disabled = true;
    try {
      if (await connectToDevice(new WifiDeckPort(target))) describe();
      else if (target) status.textContent = 'No paired deck responded at ' + target + '. Check its IP or pair again over USB.';
      else status.textContent = 'Deck unavailable. Check the network and password, or use USB.';
    } finally { selectingPort = false; refresh(); }
  }
  el('#wifiConnect').onclick = async () => {
    if (selectingPort || isUploading || pairing) return;
    const ip = address.value.trim();
    if (ip && (ip.split('.').length !== 4 ||
        ip.split('.').some(part => !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255))) {
      status.textContent = 'Enter a valid IPv4 address or leave it blank for automatic discovery.';
      return;
    }
    target = ip;
    localStorage.setItem(addressKey, target);
    wifiPaused = false;
    if (usb()) await disconnectSerial();
    await search(true);
  };
  el('#wifiUsb').onclick = async () => {
    if (selectingPort || isUploading || pairing) return;
    wifiPaused = true;
    if (connectedSerialPort?.wifi) await disconnectSerial();
    await chooseDeckPort();
    describe();
  };

  async function provision(forget) {
    if (!capable() || pairing || isUploading || selectingPort) return;
    const encode = text => Array.from(new TextEncoder().encode(text),
      byte => byte.toString(16).padStart(2, '0')).join('');
    const ssid = encode(el('#wifiSsid').value);
    const password = encode(el('#wifiPassword').value);
    if (!forget && (!ssid || ssid.length > 64 || password.length > 128)) {
      status.textContent = 'Use 1–32 bytes for the network name and up to 64 for the password.';
      return;
    }
    const port = connectedSerialPort;
    pairing = selectingPort = true;
    refresh();
    try {
      status.textContent = 'Waiting for the deck…';
      const cmd = forget ? 'WIFI_FORGET' :
        'WIFI_SET:' + ssid + ':' + password + ':' + await deckNetwork.prepare();
      // Never put credentials in the logged command queue or exported settings.
      const writer = port.writable.getWriter();
      let timer;
      try {
        const reply = new Promise(resolve => {
          wifiReply = resolve;
          timer = setTimeout(() => resolve(false), 4500);
        });
        await writer.write(new TextEncoder().encode(cmd + '\n'));
        if (!await reply) throw new Error('Pairing failed. Check that Wi-Fi firmware is installed.');
      } finally {
        clearTimeout(timer);
        wifiReply = null;
        writer.releaseLock();
      }
      await deckNetwork.commit(forget);
      if (forget) {
        localStorage.removeItem(addressKey);
        target = address.value = '';
      }
      paired = !forget;
      wifiPaused = forget;
      if (connectedSerialPort === port) await disconnectSerial();
      status.textContent = forget ? 'Pairing removed.' : 'Paired. Waiting for the deck to restart…';
    } catch (error) { status.textContent = error.message; }
    finally {
      el('#wifiPassword').value = '';
      pairing = selectingPort = false;
      refresh();
    }
  }
  el('#wifiForm').onsubmit = event => { event.preventDefault(); provision(false); };
  el('#wifiForget').onclick = () => provision(true);
  try { paired = await deckNetwork.paired(); }
  catch (error) { status.textContent = error.message; }
  setInterval(() => { refresh(); search(); }, 5000);
  search();
});
