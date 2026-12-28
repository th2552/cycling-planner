import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextRefresh } from '../js/parking.js';

const next = (from) => new Date(nextRefresh(Date.parse(from))).toISOString();

test('the next refresh is the first scheduled run after now', () => {
  assert.equal(next('2026-12-28T17:00:00Z'), '2027-01-01T18:00:00.000Z');
  assert.equal(next('2027-01-01T17:59:59Z'), '2027-01-01T18:00:00.000Z');
  assert.equal(next('2027-01-01T18:00:00Z'), '2027-02-01T18:00:00.000Z');
  assert.equal(next('2027-12-15T00:00:00Z'), '2028-01-01T18:00:00.000Z');
});

test('the app and the workflow agree on the schedule', () => {
  const workflow = readFileSync(new URL('../.github/workflows/refresh-parking.yml', import.meta.url), 'utf8');
  const [, minute, hour, day] = workflow.match(/cron: "(\d+) (\d+) (\d+) \* \*"/).map(Number);
  assert.equal(nextRefresh(Date.UTC(2027, 4, 20)), Date.UTC(2027, 5, day, hour, minute));
});
