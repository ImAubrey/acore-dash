import assert from 'node:assert/strict';
import test from 'node:test';
import { edgeOption, findOptionIndex, matchOption, placeMenu, stepOption } from './selectList.js';

const options = [
  { value: 'invalid', label: 'Invalid value', disabled: true },
  { value: '', label: 'Default (on)' },
  { value: 5, label: 'Deny' },
  { value: 'x', label: 'Off', disabled: true },
  { value: 'route', label: '仅用于路由' }
];

test('a value finds its option as text, like a form control would', () => {
  assert.equal(findOptionIndex(options, '5'), 2);
  assert.equal(findOptionIndex(options, undefined), 1);
  assert.equal(findOptionIndex(options, 'gone'), -1);
});

test('the arrow keys pass over what cannot be chosen and stop at the ends', () => {
  assert.equal(stepOption(options, 2, 1), 4);
  assert.equal(stepOption(options, 4, 1), 4);
  assert.equal(stepOption(options, 1, -1), 1);
  assert.equal(edgeOption(options), 1);
  assert.equal(edgeOption(options, true), 4);
});

test('one typed letter walks on, a longer text narrows down', () => {
  assert.equal(matchOption(options, 1, 'd'), 2);
  assert.equal(matchOption(options, 2, 'd'), 1);
  assert.equal(matchOption(options, 2, 'de'), 2);
  assert.equal(matchOption(options, 2, 'def'), 1);
  assert.equal(matchOption(options, 1, 'o'), -1);
  assert.equal(matchOption(options, 1, '仅'), 4);
});

test('the list stays on the screen and opens upwards when there is no room below', () => {
  const screen = { width: 1000, height: 800 };
  const right = placeMenu({ left: 760, top: 10, bottom: 50, width: 232 }, 340, screen);
  assert.deepEqual([right.left, right.top, right.minWidth], [652, 54, 232]);
  const low = placeMenu({ left: 20, top: 700, bottom: 734, width: 100 }, 80, screen);
  assert.deepEqual([low.left, low.top, low.bottom, low.maxHeight], [20, 'auto', 104, 360]);
  const phone = placeMenu({ left: 10, top: 10, bottom: 50, width: 340 }, 900, { width: 360, height: 640 });
  assert.deepEqual([phone.left, phone.minWidth], [8, 340]);
});
