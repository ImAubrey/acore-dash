import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanTime,
  dayKey,
  keyToDate,
  monthGrid,
  orderDays,
  rangeInputs,
  shiftMonth,
  splitInput,
} from './historyCalendar.js';

test('month grid is six Monday-first weeks around the month', () => {
  const grid = monthGrid(2026, 11); // December 2026 starts on a Tuesday
  assert.equal(grid.length, 42);
  assert.equal(grid[0].key, '2026-11-30');
  assert.equal(grid[0].inMonth, false);
  assert.equal(grid[1].key, '2026-12-01');
  assert.equal(grid[1].inMonth, true);
  assert.equal(grid.filter((cell) => cell.inMonth).length, 31);
  assert.equal(grid[41].key, '2027-01-10');
});

test('month grid handles a month that starts on Monday and a leap February', () => {
  assert.equal(monthGrid(2027, 1)[0].key, '2027-02-01');
  assert.equal(monthGrid(2028, 1).filter((cell) => cell.inMonth).length, 29);
});

test('month shifting crosses year boundaries', () => {
  assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, month: 11 });
});

test('day keys round-trip through local dates and sort as text', () => {
  assert.equal(dayKey(keyToDate('2026-03-09')), '2026-03-09');
  assert.deepEqual(orderDays('2026-12-12', '2026-12-03'), ['2026-12-03', '2026-12-12']);
});

test('a picked range becomes datetime-local values covering whole minutes', () => {
  assert.deepEqual(rangeInputs('2026-12-12', '2026-12-10', '08:30', '18:05'), {
    from: '2026-12-10T08:30:00',
    to: '2026-12-12T18:05:59.999',
  });
  assert.deepEqual(rangeInputs('2026-12-12', null), {
    from: '2026-12-12T00:00:00',
    to: '2026-12-12T23:59:59.999',
  });
  const { from, to } = rangeInputs('2026-12-12', null);
  assert.ok(new Date(from).getTime() < new Date(to).getTime());
});

test('bad times fall back and stored values split back into day and time', () => {
  assert.equal(cleanTime('25:00', '00:00'), '00:00');
  assert.equal(cleanTime('', '23:59'), '23:59');
  assert.equal(cleanTime('07:45', '00:00'), '07:45');
  assert.deepEqual(splitInput('2026-12-10T08:30:00'), { key: '2026-12-10', time: '08:30' });
  assert.equal(splitInput(''), null);
});
