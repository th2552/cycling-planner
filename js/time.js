// Singapore has no daylight saving, so its wall clock is always UTC+8, whatever the device is set to.
const SINGAPORE_OFFSET_MS = 8 * 3600 * 1000;
const local = (ms) => new Date(ms + SINGAPORE_OFFSET_MS).toISOString();

export const clock = (ms) => local(ms).slice(11, 16);
export const day = (ms) => local(ms).slice(0, 10);
export const longDay = (ms, language) =>
  new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-SG', { dateStyle: 'medium', timeZone: 'Asia/Singapore' }).format(ms);
export const toInput = (ms) => local(ms).slice(0, 16);
export const fromInput = (value) => Date.parse(`${value}:00+08:00`);
