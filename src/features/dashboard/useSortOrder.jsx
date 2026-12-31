import { useMemo, useState } from 'react';

/** A list of `{ label, value }` by value, and the button that turns it around. */
export function useSortOrder(items) {
  const [order, setOrder] = useState('desc');
  const sorted = useMemo(() => {
    const direction = order === 'desc' ? -1 : 1;
    return [...items].sort((a, b) => direction * (a.value - b.value || a.label.localeCompare(b.label)));
  }, [items, order]);
  const toggle = (
    <button
      type="button"
      className={`pill protocol-sort-toggle ${order}`}
      onClick={() => setOrder((current) => (current === 'desc' ? 'asc' : 'desc'))}
      title={`Switch to ${order === 'desc' ? 'ascending' : 'descending'} order`}
    >
      {order.toUpperCase()}
    </button>
  );
  const total = items.reduce((sum, item) => sum + item.value, 0);
  return { sorted, toggle, total };
}
