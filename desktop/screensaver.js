const screensaver = (() => {
  const faces = ['Classic', 'Digital', 'Modern', 'Rounded', 'Thin', 'Bold'];
  const defaults = {
    face: 0, size: 100, twelve: false, date: false, weather: true, title: true, page: true,
    clockColor: '#ffffff', background: '#000000', dateColor: '#ffffff', weatherColor: '#ffffff'
  };
  function normalise(raw = {}) {
    const result = { ...defaults };
    for (const [key, initial] of Object.entries(defaults)) {
      const value = raw?.[key];
      if (typeof value !== typeof initial) continue;
      if (typeof value === 'string' && !/^#[0-9a-f]{6}$/i.test(value)) continue;
      if (typeof value === 'number' && !Number.isInteger(value)) continue;
      result[key] = value;
    }
    if (!faces[result.face]) result.face = 0;
    result.size = Math.min(140, Math.max(60, result.size));
    return result;
  }
  function command(raw) {
    const s = normalise(raw);
    const flags = Number(s.twelve) | s.date << 1 | s.weather << 2 | s.title << 3 | s.page << 4;
    const colors = [s.clockColor, s.background, s.dateColor, s.weatherColor].map(c => c.slice(1));
    return 'SET_DISPLAY:' + [s.face, s.size, flags, ...colors].join(',');
  }
  function labels(raw) {
    const s = normalise(raw);
    el('#web-title-bar').style.visibility = s.title ? '' : 'hidden';
    el('#web-footer-bar').style.visibility = s.page ? '' : 'hidden';
  }
  function sync() {
    if (!connectedSerialPort || (connectedFirmwareVersion && firmwareIsOlder(connectedFirmwareVersion, '4.3.0'))) return;
    sendSerialCommand(command(cfg.deviceSettings.display));
  }

  // Classic uses the same 5x7 digit columns as the deck's built-in GFX font.
  const classic = [[62,81,73,69,62],[0,66,127,64,0],[114,73,73,73,70],[33,65,73,77,51],
    [24,20,18,127,16],[39,69,69,69,57],[60,74,73,73,49],[65,33,17,9,7],
    [54,73,73,73,54],[70,73,73,41,30],[0,0,20,0,0]];
  function clock(ctx, s, now, y, h) {
    const hour = s.twelve ? (now.getHours() + 11) % 12 + 1 : now.getHours();
    const time = [hour, now.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
    const suffix = s.twelve ? Math.max(1, Math.floor(h / 48)) : 0;
    const pixel = Math.floor(h / 8);
    const width = s.face ? 200 * h / 64 : 30 * pixel;
    ctx.save();
    ctx.translate((800 - width - 16 * suffix) / 2, y);
    ctx.fillStyle = ctx.strokeStyle = s.clockColor;
    if (suffix) {
      ctx.font = 'bold ' + suffix * 9 + 'px monospace';
      ctx.fillText(now.getHours() < 12 ? 'AM' : 'PM', width + 10 * suffix, h - 10 * suffix);
    }
    if (!s.face) {
      [...time].forEach((digit, i) => classic[digit === ':' ? 10 : Number(digit)].forEach((bits, x) => {
        for (let row = 0; row < 7; row++) {
          if (bits & (1 << row)) ctx.fillRect((6*i+x)*pixel, row*pixel, pixel, pixel);
        }
      }));
    } else {
      ctx.scale(h/64, h/64);
      ctx.lineWidth = clockFaces.widths[s.face];
      ctx.lineJoin = ctx.lineCap = 'round';
      const digits = s.face === 1 ? clockFaces.digital : clockFaces.modern;
      [...time].forEach((digit, i) => {
        if (digit === ':') {
          for (const v of [22,42]) {
            ctx.beginPath(); ctx.arc(100,v,3.5,0,2*Math.PI); ctx.fill();
          }
          return;
        }
        const x = [0,46,0,114,160][i];
        for (const path of digits[digit]) {
          ctx.beginPath();
          ctx.moveTo(x + path[0], path[1]);
          for (let p = 2; p < path.length; p += 2) ctx.lineTo(x + path[p], path[p+1]);
          ctx.stroke();
        }
      });
    }
    ctx.restore();
  }

  let forecast;
  function preview(canvas, s) {
    const ctx = canvas.getContext('2d'), now = new Date();
    ctx.fillStyle = s.background;
    ctx.fillRect(0,0,800,480);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const h = Math.floor(Math.min(480*s.size/300, (s.twelve ? 784 : 800)*64/(s.face ? 222 : 262)));
    const above = (Number(s.date) + Number(s.weather)) * 34;
    let y = Math.floor((480 - above - (s.weather ? 92 : 0) - h)/2);
    function text(value, color, size, top) {
      ctx.fillStyle = color;
      ctx.font = '600 ' + size + 'px monospace';
      ctx.fillText(value, 400, top, 770);
    }
    if (s.weather) {
      text(cfg.weather?.city || 'Sample city', s.weatherColor, 24, y);
      y += 34;
    }
    if (s.date) {
      text(now.toLocaleDateString('en-GB', {day:'2-digit',month:'short',year:'numeric'}), s.dateColor, 24, y);
      y += 34;
    }
    clock(ctx,s,now,y,h);
    if (s.weather) {
      const fahrenheit = cfg.weather?.units === 'fahrenheit';
      const sample = forecast?.city === cfg.weather?.city && forecast?.fahrenheit === fahrenheit ? forecast : null;
      text((sample?.temp ?? (fahrenheit ? 72 : 22)) + (fahrenheit ? ' °F' : ' °C'), s.weatherColor, 46, y+h+12);
      text(sample?.description || 'Sample weather', s.weatherColor, 19, y+h+70);
    }
  }

  const html = `
    <label data-i18n="settings.screensaver">Screensaver</label>
    <section class="group-box" id="screenStyle">
      <div class="screen-split">
        <div>
          <canvas width="800" height="480" aria-label="Screensaver preview"></canvas>
          <p>Enable screen sleep under Device. Choose your city under Weather.</p>
          <strong>Deck pages</strong>
          <label><input type="checkbox" name="title"> Show deck title</label>
          <label><input type="checkbox" name="page"> Show page name</label>
        </div>
        <div>
          <label>Clock font <select name="face">${faces.map((name,i) => '<option value="'+i+'">'+name+'</option>').join('')}</select></label>
          <label>Size <input type="range" min="60" max="140" step="5" name="size"><output></output></label>
          <label><input type="checkbox" name="twelve"> 12-hour clock with AM/PM</label>
          <label>Clock colour <input type="color" name="clockColor"></label>
          <label>Background <input type="color" name="background"></label>
          <div><label><input type="checkbox" name="date"> Show date</label><input type="color" aria-label="Date colour" name="dateColor"></div>
          <div><label><input type="checkbox" name="weather"> Show weather</label><input type="color" aria-label="Weather text colour" name="weatherColor"></div>
        </div>
      </div>
      <div class="studio-actions"><button type="button" id="screenReset">Reset preview</button>
        <span role="status"></span><button type="button" id="screenApply" class="primary">Apply</button></div>
    </section>`;
  function mount(dialog) {
    const root = dialog.querySelector('#screenStyle');
    const status = root.querySelector('[role=status]');
    const fields = [...root.querySelectorAll('[name]')];
    let draft, dirty = false;
    function paint() {
      root.querySelector('output').textContent = draft.size + '%';
      preview(root.querySelector('canvas'), draft);
    }
    function load(raw) {
      draft = normalise(raw);
      for (const input of fields) input[input.type === 'checkbox' ? 'checked' : 'value'] = draft[input.name];
      paint();
    }
    function changed() {
      dirty = true;
      status.textContent = 'Preview only. Apply or choose Done to save.';
      paint();
    }
    function apply() {
      cfg.deviceSettings.display = { ...draft };
      labels(draft);
      saveConfig();
      dirty = false;
      if (!connectedSerialPort) status.textContent = 'Saved. Will sync when connected.';
      else if (connectedFirmwareVersion && firmwareIsOlder(connectedFirmwareVersion, '4.3.0'))
        status.textContent = 'Saved. Install firmware 4.3.0 to apply on the deck.';
      else {
        status.textContent = 'Sending to deck…';
        syncTimeWithDevice();
        sync();
      }
    }
    load(cfg.deviceSettings.display);
    root.oninput = ({target}) => {
      const key = target.name;
      draft[key] = target.type === 'checkbox' ? target.checked :
        typeof defaults[key] === 'number' ? Number(target.value) : target.value;
      changed();
    };
    root.querySelector('#screenReset').onclick = () => { load(defaults); changed(); };
    root.querySelector('#screenApply').onclick = apply;
    const timer = setInterval(() => {
      if (!dialog.isConnected) clearInterval(timer);
      else if (!root.hidden) paint();
    }, 10000);
    dialog.addEventListener('close', () => clearInterval(timer), { once: true });
    return () => { if (dirty) apply(); };
  }
  return { html, mount, command, sync, labels, normalise, preview,
    setWeather(data) { forecast = data; } };
})();
