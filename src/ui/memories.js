import { state, MODE } from '../state.js';
import { sites, heightAt } from '../world/terrain.js';
import './memories.css';

export function createMemoryTrail(boards, props, camera, hud) {
  const [mill, light, cabin] = sites;
  const stops = [
    { name: 'Welcome Arch', ...props.spawn },
    { name: 'Campfire', ...props.campfire.position },
    mill, cabin, light,
  ].slice(0, boards.length);
  const visited = new Set();
  const key = name => 'kimpossible:trail:v1:' + name;
  for (const stop of stops) {
    try {
      if (localStorage.getItem(key(stop.name))) visited.add(stop);
    } catch { /* Storage is optional in private sessions. */ }
  }

  const badge = document.createElement('div');
  badge.id = 'trail';
  badge.hidden = true;
  badge.innerHTML = '<strong>Memory trail</strong><br><span></span>';
  document.querySelector('#hud').append(badge);
  const album = document.createElement('dialog');
  album.id = 'memories';
  album.setAttribute('aria-label', 'Memory trail gallery');
  album.innerHTML = `
    <header><strong></strong><button>Back [Esc]</button></header>
    <section></section>
    <article hidden>
      <button>▦ All photos</button>
      <img>
      <footer><button aria-label="Previous photo">←</button><span></span>
      <button aria-label="Next photo">→</button></footer>
    </article>`;
  document.body.append(album);
  const grid = album.querySelector('section');
  const viewer = album.querySelector('article');
  const large = viewer.querySelector('img');
  const title = album.querySelector('strong');
  const photos = boards.map((board, i) => {
    const stop = stops[Math.floor(i * stops.length / boards.length)];
    const { file, year, caption } = board.photo;
    const label = [year, caption].filter(Boolean).join(' · ');
    const button = document.createElement('button');
    const image = new Image();
    image.alt = label || stop.name;
    const fallback = () => {
      const source = board.imgMat.map.image;
      return source.src || source.toDataURL();
    };
    image.onerror = () => {
      image.onerror = null;
      image.src = fallback();
    };
    image.src = file ? '/assets/billboards/' + encodeURIComponent(file) : fallback();
    const text = document.createElement('span');
    button.append(image, text);
    grid.append(button);
    button.onclick = () => show(i);
    return { stop, label, button, image, text };
  });
  let current = -1;
  function refresh() {
    const progress = visited.size + '/' + stops.length;
    title.textContent = 'Memory trail · ' + progress;
    badge.querySelector('strong').textContent = 'Memory trail · ' + progress;
    for (const { stop, button, image, text, label } of photos) {
      button.disabled = image.hidden = !visited.has(stop);
      text.textContent = button.disabled ? '◆ Visit ' + stop.name : label || stop.name;
    }
  }
  refresh();

  function show(index) {
    current = index;
    grid.hidden = true;
    viewer.hidden = false;
    const { image, stop, label } = photos[index];
    large.src = image.src;
    large.alt = image.alt;
    viewer.querySelector('span').textContent = [stop.name, label].filter(Boolean).join(' · ');
    viewer.querySelector('button').focus();
  }
  function step(direction) {
    let i = current;
    do i = (i + direction + photos.length) % photos.length;
    while (photos[i].button.disabled);
    show(i);
  }
  function overview() {
    viewer.hidden = true;
    grid.hidden = false;
    photos[current]?.button.focus();
    current = -1;
  }
  const close = album.querySelector('header button');
  const [back, prev, next] = viewer.querySelectorAll('button');
  close.onclick = () => album.close();
  back.onclick = overview;
  prev.onclick = () => step(-1);
  next.onclick = () => step(1);
  function open() {
    overview();
    album.showModal();
  }
  window.addEventListener('keydown', e => {
    if (!album.open) return;
    if (current >= 0 && e.code.startsWith('Arrow')) {
      e.preventDefault();
      step(['ArrowRight', 'ArrowDown'].includes(e.code) ? 1 : -1);
    }
  }, true);

  const hint = badge.querySelector('span');
  function update() {
    badge.hidden = false;
    const { x, y, z } = state.player.pos;
    const distance = stop => Math.hypot(stop.x - x, stop.z - z);
    const riding = state.mode === MODE.COASTER;
    for (const stop of stops) {
      if (riding || visited.has(stop) || distance(stop) > (stop === stops[1] ? 7 : 18)
          || Math.abs(y - heightAt(x,z)) > 6) continue;
      visited.add(stop);
      try { localStorage.setItem(key(stop.name), '1'); } catch { /* Session only */ }
      refresh();
      hud.toast(stop.name + ' · New photos! Esc → Memory trail.');
    }
    const target = stops.find(stop => !visited.has(stop));
    let line = '★ Trail complete';
    if (target && riding) line = 'Next · ' + target.name;
    else if (target) {
      const forward = camera.matrixWorld.elements;
      const angle = Math.atan2(target.x-x, z-target.z) - Math.atan2(-forward[8], forward[10]);
      const arrow = '↑↗→↘↓↙←↖'[(Math.round(angle * 4 / Math.PI) + 8) % 8];
      line = arrow + ' ' + target.name + ' · ' + Math.round(distance(target)) + ' m';
    }
    if (hint.textContent !== line) hint.textContent = line;
  }
  return { update, open };
}
