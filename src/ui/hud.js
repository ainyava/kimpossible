// DOM HUD: interaction prompt, coaster speedometer, adventurer list, billboard caption,
// toasts, network indicator and crosshair. Pure DOM updates driven by main.
const byId = (id) => document.getElementById(id);

export function createHUD() {
  const crosshair = byId('crosshair');
  const prompt = byId('prompt');
  const speedo = byId('speedo');
  const speedVal = byId('speedVal');
  const speedGage = byId('speedGage');
  const playerList = byId('playerList');
  const caption = byId('caption');
  const capYear = byId('capYear');
  const capText = byId('capText');
  const toastBox = byId('toast');
  const netstate = byId('netstate');
  const netLabel = byId('netLabel');

  let captionTimer = 0;

  function setPrompt(html) {
    if (!prompt) return;
    if (html) { prompt.innerHTML = html; prompt.classList.add('show'); }
    else prompt.classList.remove('show');
  }
  function setSpeed(kmh, ratio) {
    if (!speedo) return;
    speedo.classList.add('show');
    if (speedVal) speedVal.textContent = Math.round(kmh);
    if (speedGage) speedGage.style.width = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
  }
  function hideSpeed() { speedo?.classList.remove('show'); }
  function setCrosshair(on) { crosshair?.classList.toggle('show', !!on); }

  function setCaption(photo) {
    if (!caption) return;
    if (!photo) { caption.classList.remove('show'); return; }
    capYear.textContent = photo.year || '';
    capText.textContent = photo.caption || '';
    caption.classList.add('show');
    captionTimer = 4;
  }
  function tickCaption(dt) {
    if (captionTimer > 0) { captionTimer -= dt; if (captionTimer <= 0) caption?.classList.remove('show'); }
  }

  function setPlayers(entries) {
    if (!playerList) return;
    playerList.innerHTML = '';
    for (const e of entries) {
      const li = document.createElement('li');
      if (e.me) li.classList.add('me');
      const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = e.color;
      const name = document.createElement('span'); name.textContent = e.name;
      li.appendChild(dot); li.appendChild(name);
      if (e.tag) { const t = document.createElement('span'); t.className = 'tag'; t.textContent = e.tag; li.appendChild(t); }
      playerList.appendChild(li);
    }
  }

  function toast(text, duration = 3700) {
    if (!toastBox) return;
    const t = document.createElement('div'); t.className = 't'; t.textContent = text;
    toastBox.appendChild(t);
    const dismiss = () => t.remove();
    setTimeout(dismiss, duration);
    return dismiss;
  }

  function setNet(connected) {
    if (!netstate) return;
    netstate.classList.toggle('up', !!connected);
    netstate.classList.toggle('down', !connected);
    if (netLabel) netLabel.textContent = connected ? 'online · 2p' : 'solo';
  }

  return { setPrompt, setSpeed, hideSpeed, setCrosshair, setCaption, tickCaption, setPlayers, toast, setNet };
}
