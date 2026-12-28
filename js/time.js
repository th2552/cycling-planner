// Singapore has no daylight saving, so its wall clock is always UTC+8, whatever the device is set to.
const OFFSET_MS = 8 * 3600 * 1000;
const local = (ms) => new Date(ms + OFFSET_MS).toISOString();

export const clock = (ms) => local(ms).slice(11, 16);
export const day = (ms) => local(ms).slice(0, 10);
export const toInput = (ms) => local(ms).slice(0, 16);
export const fromInput = (value) => Date.parse(`${value}:00+08:00`);
