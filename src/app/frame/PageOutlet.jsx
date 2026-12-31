import React from 'react';
import { HistoryPanel } from '../../features/accessHistory/HistoryPanel';
import { DashboardPanel } from '../../features/dashboard/DashboardPanel';
import { ConnectionsPanel } from '../../features/connections/ConnectionsPanel';
import { NodesPanel } from '../../features/nodes/NodesPanel';
import { RulesPanel } from '../../features/rules/RulesPanel';
import { SubscriptionsPanel } from '../../features/subscriptions/SubscriptionsPanel';
import { InboundsPanel } from '../../features/inbounds/InboundsPanel';
import { LogsPanel } from '../../features/logs/LogsPanel';
import { SettingsPanel } from '../../features/settings/SettingsPanel';
import { PageActiveContext } from '../../features/common/pageActive';

// Which component draws each page. Rules and firewall share one workspace.
const PAGE_VIEWS = {
  'access-history': HistoryPanel,
  dashboard: DashboardPanel,
  connections: ConnectionsPanel,
  nodes: NodesPanel,
  rules: RulesPanel,
  firewall: RulesPanel,
  subscriptions: SubscriptionsPanel,
  inbounds: InboundsPanel,
  logs: LogsPanel,
  settings: SettingsPanel
};

const sameProps = (previous, next) => {
  const keys = Object.keys(next);
  return keys.length === Object.keys(previous).length
    && keys.every((key) => Object.is(previous[key], next[key]));
};

// A page is drawn again when something it shows changed. A hidden page keeps
// what it last showed and waits until it is back, so it costs nothing.
const Page = React.memo(function Page({ pageKey, active, view: View, viewProps }) {
  const shownProps = React.useRef(viewProps);
  if (active) shownProps.current = viewProps;
  return (
    <main className="content" data-page={pageKey} hidden={!active}>
      <PageActiveContext.Provider value={active}>
        <View {...shownProps.current} />
      </PageActiveContext.Provider>
    </main>
  );
}, (previous, next) => previous.active === next.active
  && (!next.active || sameProps(previous.viewProps, next.viewProps)));

/**
 * Mounts a page on its first visit and keeps it. Going back to it shows the
 * same elements at the same scroll position at once; its data is refreshed
 * behind them.
 */
export function PageOutlet({ page, pageProps }) {
  const [visited, setVisited] = React.useState(() => [page]);
  const stackRef = React.useRef(null);
  const scrollRef = React.useRef(new Map());
  if (!visited.includes(page)) setVisited([...visited, page]);

  // The pages share the frame's viewport, so each one's position is kept here.
  React.useLayoutEffect(() => {
    const viewport = stackRef.current?.closest('.app-shell-scroll-viewport');
    if (!viewport) return undefined;
    const positions = scrollRef.current;
    viewport.scrollTop = positions.get(page) || 0;
    const remember = () => positions.set(page, viewport.scrollTop);
    viewport.addEventListener('scroll', remember, { passive: true });
    return () => viewport.removeEventListener('scroll', remember);
  }, [page]);

  return (
    <div className="page-stack" ref={stackRef}>
      {visited.map((key) => {
        const View = PAGE_VIEWS[key];
        const props = pageProps?.[key];
        if (!View || !props) return null;
        // viewKey starts a page afresh when its data source changes (History per server).
        const { viewKey = '', ...viewProps } = props;
        return (
          <Page key={`${key}:${viewKey}`} pageKey={key} active={key === page} view={View} viewProps={viewProps} />
        );
      })}
    </div>
  );
}
