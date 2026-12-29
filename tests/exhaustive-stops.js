import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SOURCE = fileURLToPath(new URL('../js/stops.js', import.meta.url));
const GEO = new URL('../js/geo.js', import.meta.url).href;
const UNIT = 100;
const MAX_LENGTH = 10;
const STEPS = [2, 3, 4, 5, 7];
const SLOT = [null, { detour: 0, racks: 5 }, { detour: 50, racks: 20 }];
const SAME_PLACE_M = 30;

function violated(length, step, candidates, plan) {
  let from = { along: 0, detour: 0 };
  for (const stop of plan.stops) {
    const gap = (c) => from.detour + c.along - from.along + c.detour;
    const inWindow = candidates.filter((c) => c.along > from.along && gap(c) >= step / 2 && gap(c) <= step);
    const early = candidates.filter((c) => c.along > from.along && c.along < length && gap(c) < step / 2 && c.detour + length - c.along <= step);
    if (!(stop.along > from.along && stop.along < length)) return 'stops move forward and lie before the destination';
    if (!candidates.some((c) => c.spot === stop.spot)) return 'every stop is a real parking spot';
    if (gap(stop) > step && !stop.gapTooLong) return 'a gap longer than the interval is flagged';
    if (stop.gapTooLong && inWindow.length + early.length > 0) return 'a gap is flagged only when no spot was in time';
    if (gap(stop) < step / 2 && (inWindow.length > 0 || !early.some((c) => c.spot === stop.spot))) return 'an early stop is made only when it brings the destination within reach';
    if (!stop.gapTooLong && inWindow.some((c) => c.along > stop.along + SAME_PLACE_M)) return 'the latest spot in time is chosen';
    if (from.detour + length - from.along <= step) return 'no stop is added once the destination is in reach';
    from = stop;
  }
  if ((from.detour + length - from.along > step) !== plan.finalGapTooLong) return 'the last leg is flagged exactly when it is too long';
  if (plan.finalGapTooLong && candidates.some((c) => c.along > from.along && c.along < length && from.detour + c.along - from.along + c.detour <= step && c.detour + length - c.along <= step)) return 'a long last leg is accepted only when no spot splits it';
  return null;
}

function* layouts() {
  for (let units = 1; units <= MAX_LENGTH; units++) {
    const slots = units - 1;
    for (let code = 0; code < SLOT.length ** slots; code++) {
      const candidates = [];
      for (let i = 0, rest = code; i < slots; i++, rest = Math.floor(rest / SLOT.length)) {
        const slot = SLOT[rest % SLOT.length];
        if (slot) candidates.push({ along: (i + 1) * UNIT, detour: slot.detour, spot: { racks: slot.racks, sheltered: false } });
      }
      yield { length: units * UNIT, candidates };
    }
  }
}

function check(placeStops) {
  let cases = 0;
  for (const { length, candidates } of layouts()) {
    for (const s of STEPS) {
      cases++;
      const step = s * UNIT;
      const property = violated(length, step, candidates, placeStops(length, step, candidates));
      if (property) return { cases, property, length, step, candidates };
    }
  }
  return { cases };
}

const describe = (r) => `"${r.property}" fails on a ${r.length} m route with a ${r.step} m interval and parking at `
  + (r.candidates.map((c) => `${c.along} m (detour ${c.detour} m)`).join(', ') || 'no point');

const load = async (code) => {
  const src = code.replace("'./geo.js'", `'${GEO}'`);
  return (await import(`data:text/javascript,${encodeURIComponent(src)}`)).placeStops;
};

const source = readFileSync(SOURCE, 'utf8');
const result = check(await load(source));
if (result.property) {
  console.log(`FAIL ${describe(result)}`);
  process.exit(1);
}
console.log(`PASS all 9 properties hold in ${result.cases} cases`);

if (process.argv.includes('--mutants')) {
  const mutants = [
    ['ignore the detour in the gap', 'from.detour + (c.along - from.along) + c.detour', 'c.along - from.along'],
    ['never flag a long gap', 'gapTooLong: useful.length === 0', 'gapTooLong: false'],
    ['always flag', 'gapTooLong: useful.length === 0', 'gapTooLong: true'],
    ['pick the earliest spot', 'Math.max(...useful.map', 'Math.min(...useful.map'],
    ['stop one interval too early', '> metresPerInterval) {\n    const ahead', '> metresPerInterval * 1.5) {\n    const ahead'],
    ['allow stops past the destination check', '> metresPerInterval) {\n    const ahead', '> metresPerInterval * 0.5) {\n    const ahead'],
    ['never use an early spot', 'inTime.length > 0 ? inTime : reachingTheEnd', 'inTime'],
    ['use any early spot', 'inTime.length > 0 ? inTime : reachingTheEnd', 'inTime.length > 0 ? inTime : early'],
    ['hide a long last leg', 'finalGapTooLong: true', 'finalGapTooLong: false'],
  ];
  let survived = 0;
  for (const [name, from, to] of mutants) {
    if (source.split(from).length !== 2) throw new Error(`mutant "${name}" no longer matches js/stops.js`);
    const r = check(await load(source.replace(from, to)));
    if (!r.property) survived++;
    console.log(r.property ? `CAUGHT ${name}: ${describe(r)}` : `SURVIVED ${name}`);
  }
  process.exit(survived ? 1 : 0);
}
