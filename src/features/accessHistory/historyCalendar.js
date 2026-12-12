// Calendar helpers for the access history time range picker. Everything is local time,
// and days are identified by a 'YYYY-MM-DD' key so they compare as plain strings.

const pad = (value, size = 2) => String(value).padStart(size, '0');

export function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function keyToDate(key) {
  const [year, month, day] = String(key).split('-').map(Number);
  return new Date(year, month - 1, day);
}

// Six weeks, Monday first, covering the given month (month is 0-based).
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(year, month, 1 - lead + index);
    return {
      key: dayKey(date),
      day: date.getDate(),
      inMonth: date.getMonth() === first.getMonth(),
    };
  });
}

export function shiftMonth(year, month, delta) {
  const date = new Date(year, month + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() };
}

export function orderDays(a, b) {
  return a <= b ? [a, b] : [b, a];
}

// 'HH:MM' or 'HH:MM:SS', else the fallback.
export function cleanTime(value, fallback) {
  return /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(String(value || '')) ? value : fallback;
}

// Values in the shape <input type="datetime-local"> uses; the end covers its whole minute.
export function rangeInputs(startKey, endKey, startTime = '00:00', endTime = '23:59') {
  const [from, to] = orderDays(startKey, endKey || startKey);
  const begin = cleanTime(startTime, '00:00');
  const finish = cleanTime(endTime, '23:59');
  return {
    from: `${from}T${begin.length === 5 ? begin + ':00' : begin}`,
    to: `${to}T${finish.length === 5 ? finish + ':59.999' : finish + '.999'}`,
  };
}

// Splits a stored datetime-local value back into a day key and 'HH:MM'.
export function splitInput(value) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(String(value || ''));
  return match ? { key: match[1], time: match[2] } : null;
}
