import { state, MODE } from '../state.js';
import { currentHour, currentSeason, seasons, settings, weatherTypes } from '../world/settings.js';
import './menu.css';

const items = {
  R: ['Race', 'Drive to the checkered gate. Race solo or have a friend join in another car.'],
  T: ['Treasure hunt', 'Follow the arrow to both map pieces. Press E on foot to collect them and open the chest.'],
  F: ['Fishing', 'Walk to the lake marker. Press E to cast, then E again when the fish bites.'],
};
const title = value => value[0].toUpperCase() + value.slice(1);
function clock() {
  const minutes = Math.floor(currentHour() * 60 + 1e-8);
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':');
}

export function createMenu(controller, activities, memories, changeWorld) {
  const menu = document.createElement('dialog');
  menu.id = 'game-menu';
  menu.setAttribute('aria-labelledby', 'menu-title');
  menu.innerHTML = '<header><h2 id="menu-title"></h2><output></output></header><section></section>';
  document.body.append(menu);
  const body = menu.querySelector('section');
  const status = menu.querySelector('output');
  let back, syncControls;
  window.addEventListener('worldchange', event => {
    refresh();
    if (menu.open) syncControls?.(event.detail);
  });
  function refresh() {
    if (menu.open) status.value = title(currentSeason()) + ' · ' + clock();
  }
  setInterval(refresh, 1000);

  function page(name, parent) {
    syncControls = null;
    back = parent;
    menu.querySelector('h2').textContent = name;
    body.replaceChildren();
    refresh();
  }
  function button(label, action, disabled = false) {
    const el = document.createElement('button');
    el.textContent = label;
    el.disabled = disabled;
    el.onclick = action;
    body.append(el);
    if (menu.open && !body.contains(document.activeElement) && !disabled) el.focus();
  }
  function note(text) {
    const p = document.createElement('p');
    p.textContent = text;
    body.append(p);
  }
  function resume() {
    menu.close();
    if (state.mode !== MODE.CAR) controller.lock();
  }
  function home() {
    page('Forest menu', resume);
    button('Activities →', list);
    button('Memory trail →', memories.open);
    button('World settings →', world);
    button('Resume [Esc]', resume);
  }
  function list() {
    page('Activities', home);
    const riding = state.mode === MODE.COASTER;
    if (riding) note('Leave the coaster to start an activity.');
    for (const [id, [name, hint]] of Object.entries(items)) {
      const active = activities.mode === id;
      button(name + (active ? ' · Active' : ' →'), () => {
        page(name, list);
        note(hint);
        button(active ? 'Stop activity' : 'Start ' + name.toLowerCase(), () => {
          activities.select(active ? '' : id);
          resume();
        });
        button('← Back [Esc]', list);
      }, riding);
    }
    button('← Back [Esc]', home);
  }
  function world() {
    page('World settings', home);
    function field(name, control) {
      const label = document.createElement('label');
      label.append(name, control);
      body.append(label);
    }
    function choice(key, options, auto) {
      const select = document.createElement('select');
      select.add(new Option(auto, ''));
      for (const value of options) select.add(new Option(title(value), value));
      select.value = settings[key];
      select.onchange = () => changeWorld(key, select.value);
      field(title(key), select);
      return select;
    }
    const season = choice('season', seasons, 'Automatic');
    const weather = choice('weather', weatherTypes, 'Automatic');
    const time = document.createElement('input');
    time.type = 'time';
    time.value = clock();
    time.onchange = () => {
      if (!time.value) return;
      const [h, m] = time.value.split(':').map(Number);
      changeWorld('hour', h + m / 60);
    };
    field('Fixed time', time);
    function updateClockMode() {
      toggle.textContent = settings.hour === null ? 'Freeze at selected time' : 'Resume 24-minute cycle';
    }
    const toggle = document.createElement('button');
    toggle.onclick = () => {
      if (settings.hour === null) return time.onchange();
      changeWorld('hour', null);
    };
    syncControls = key => {
      if (key === 'season') season.value = settings.season;
      if (key === 'weather') weather.value = settings.weather;
      if (key === 'hour') {
        time.value = clock();
        updateClockMode();
      }
    };
    body.append(toggle);
    updateClockMode();
    note('Changes apply to everyone online. One real second equals one game minute. Editing the time freezes the clock.');
    button('← Back [Esc]', home);
  }
  function open() {
    if (!state.started || document.querySelector('dialog[open]')) return;
    state.keys.clear();
    home();
    menu.showModal();
    refresh();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  menu.oncancel = e => {
    e.preventDefault();
    back();
  };
  window.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) {
      e.stopPropagation();
    } else if (e.key === 'Escape' && !e.repeat && state.started) {
      e.preventDefault();
      open();
    }
  }, true);
  // Browsers can consume Escape themselves when releasing the mouse.
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement) open();
    else if (document.querySelector('dialog[open]')) document.exitPointerLock();
  });
}
