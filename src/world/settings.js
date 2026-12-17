import { CONFIG } from '../config.js';

export const seasons = ['spring', 'summer', 'autumn', 'winter'];
export const weatherTypes = ['clear', 'rain', 'snow'];
const params = new URLSearchParams(location.search);
const hour = params.get('hour');
export const settings = {
  season: seasons.includes(params.get('season')) ? params.get('season') : '',
  weather: weatherTypes.includes(params.get('weather')) ? params.get('weather') : '',
  hour: hour?.trim() && +hour >= 0 && +hour < 24 ? +hour : null,
};

export function currentSeason(date = new Date()) {
  return settings.season || seasons[Math.floor(((date.getMonth() + 10) % 12) / 3)];
}

export function currentHour(now = Date.now()) {
  const cycleMs = CONFIG.sky.cycleMinutes * 60000;
  return settings.hour ?? (now % cycleMs) / cycleMs * 24;
}

export function setWorldOption(key, value) {
  settings[key] = key === 'hour' ? (value === '' ? null : Number(value)) : value;
  const url = new URL(location.href);
  if (value === '') url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  history.replaceState(history.state, '', url);
}
