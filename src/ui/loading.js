// Loading screen + start gate. The gate exists because browsers require a user gesture to
// start AudioContext and to enter pointer lock.
const byId = (id) => document.getElementById(id);

export function createLoading() {
  const el = byId('loading');
  const bar = byId('loadBar');
  const pct = byId('loadPct');
  const hint = byId('loadHint');
  const gate = byId('gate');
  const playBtn = byId('playBtn');

  function set(p, h) {
    if (bar) bar.style.width = `${Math.round(p * 100)}%`;
    if (pct) pct.textContent = `${Math.round(p * 100)}%`;
    if (h && hint) hint.textContent = h;
  }
  function hide() { el?.classList.add('hidden'); }
  function showGate(onStart) {
    gate?.classList.add('show');
    if (playBtn) playBtn.onclick = () => {
      const nameInput = document.getElementById('playerName');
      const playerName = nameInput?.value.trim() || null;
      gate.classList.remove('show');
      onStart(playerName);
    };

    // Allow pressing Enter to start
    const nameInput = document.getElementById('playerName');
    if (nameInput) {
      nameInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') playBtn.click();
      });
    }
  }
  return { set, hide, showGate };
}
