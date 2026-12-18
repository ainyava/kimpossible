export const seasons = ['spring', 'summer', 'autumn', 'winter'];
export const weatherTypes = ['clear', 'rain', 'storm', 'snow', 'mist'];

export function validOption(key, value) {
  switch (key) {
    case 'fire': return typeof value === 'boolean';
    case 'season': return value === '' || seasons.includes(value);
    case 'weather': return value === '' || weatherTypes.includes(value);
    case 'hour': return value === null || (Number.isFinite(value) && value >= 0 && value < 24);
    default: return false;
  }
}
