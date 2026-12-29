import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { translator } from '../js/i18n.js';

const { fields, rows } = JSON.parse(readFileSync(new URL('../data/parking.json', import.meta.url)));

test('every rack type in the data reads as text in both languages', () => {
  const types = new Set(rows.map((r) => r[fields.indexOf('type')]));
  for (const type of types) {
    assert.doesNotMatch(translator('en').rackType(type), /_/);
    assert.match(translator('zh').rackType(type), /[\u4e00-\u9fff]/, type);
  }
});

test('rain forecasts are translated, and an unknown one stays as NEA wrote it', () => {
  assert.equal(translator('zh').forecast('Heavy Thundery Showers'), '强雷阵雨');
  assert.equal(translator('en').forecast('Heavy Thundery Showers'), 'Heavy Thundery Showers');
  assert.equal(translator('zh').forecast('Rain of frogs'), 'Rain of frogs');
});
