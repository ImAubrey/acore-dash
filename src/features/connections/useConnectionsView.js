import { useMemo, useRef, useState } from 'react';
import { buildConnectionsView, toSearchText } from '../../dashboardShared';
import { NO_RATES, measureConnectionRates } from './connectionRates';
import { filterConnectionGroups } from './connectionSearch';
import { sortConnections } from './connectionOrder';

const NOTHING_EXPANDED = new Map();

/** Rates of the live groups, measured with every snapshot. */
function useConnectionRates(groups) {
  const last = useRef(NO_RATES);
  return useMemo(() => {
    last.current = measureConnectionRates(groups, last.current);
    return last.current;
  }, [groups]);
}

/** Which rows are open: what was clicked, or else the default. A new list starts over. */
export function useExpandedRows(list) {
  const [openByDefault, setOpenByDefault] = useState(false);
  const [state, setState] = useState({ list, rows: NOTHING_EXPANDED });
  const rows = state.list === list ? state.rows : NOTHING_EXPANDED;
  const isExpanded = (id) => rows.get(id) ?? openByDefault;
  return {
    openByDefault,
    isExpanded,
    toggle: (id) => {
      if (id) setState({ list, rows: new Map(rows).set(id, !isExpanded(id)) });
    },
    toggleDefault: () => {
      setOpenByDefault((open) => !open);
      setState({ list, rows: NOTHING_EXPANDED });
    }
  };
}

/** The groups on screen: live or closed ones, grouped, ordered and searched. */
export function useConnectionsView({ connections, closedConnections, listMode, viewMode, sortKey, sortDir, searchTerms }) {
  const closed = listMode === 'closed';
  const liveGroups = useMemo(() => buildConnectionsView(connections, viewMode), [connections, viewMode]);
  const rates = useConnectionRates(liveGroups);
  const closedGroups = useMemo(
    () => (closed ? buildConnectionsView(closedConnections, viewMode) : []),
    [closed, closedConnections, viewMode]
  );
  const groups = closed ? closedGroups : liveGroups;
  const visible = useMemo(() => {
    if (listMode === 'blocked') return [];
    const sorted = sortConnections(groups, { key: sortKey, dir: sortDir }, closed ? null : rates);
    return filterConnectionGroups(sorted, searchTerms, toSearchText);
  }, [listMode, groups, rates, closed, sortKey, sortDir, searchTerms]);
  return { visible, rates };
}
