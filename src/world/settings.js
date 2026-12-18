import { CONFIG } from '../config.js';

import { seasons, weatherTypes, validOption } from './options.js';
export { seasons, weatherTypes };

let offset = null;
export function syncClock(serverTime) {
  offset = Number.isFinite(serverTime) ? serverTime - Date.now() : null;
}
export const worldNow = () => Date.now() + (offset ?? 0);

const params = new URLSearchParams(location.search);
const hour = params.get('hour');
export const settings = {
  fire: false,
  season: seasons.includes(params.get('season')) ? params.get('season') : '',
  weather: weatherTypes.includes(params.get('weather')) ? params.get('weather') : '',
  hour: hour?.trim() && +hour >= 0 && +hour < 24 ? +hour : null,
};

export function currentSeason(date = new Date(worldNow())) {
  const month = offset === null ? date.getMonth() : date.getUTCMonth();
  return settings.season || seasons[Math.floor(((month + 10) % 12) / 3)];
}

export function currentHour(now = worldNow()) {
  const cycleMs = CONFIG.sky.cycleMinutes * 60000;
  return settings.hour ?? (now % cycleMs) / cycleMs * 24;
}

export function setWorldOption(key, value) {
  if (!validOption(key, value) || settings[key] === value) return;
  settings[key] = value;
  if (key === 'fire') return;
  const url = new URL(location.href);
  if (value === '' || value === null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  history.replaceState(history.state, '', url);
  window.dispatchEvent(new CustomEvent('worldchange', { detail: key }));
}
