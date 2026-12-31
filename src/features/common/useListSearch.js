import { useMemo, useState } from 'react';
import { highlightSearchText, toSearchText } from '../../dashboardShared';

/**
 * Search over the entries of a config list. A match keeps the position it has
 * in the config, which editing, moving and deleting go by.
 */
export function useListSearch(items, toText = toSearchText) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const entries = useMemo(() => {
    const all = items.map((item, index) => ({ item, index }));
    return term ? all.filter(({ item }) => toText(item).toLowerCase().includes(term)) : all;
  }, [items, term, toText]);
  const highlight = useMemo(() => (value) => highlightSearchText(value, term), [term]);
  return { query, setQuery, searching: term !== '', entries, highlight };
}
