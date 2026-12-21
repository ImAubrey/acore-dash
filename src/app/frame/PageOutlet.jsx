import { HistoryPanel } from '../../features/accessHistory/HistoryPanel';
import { DashboardPanel } from '../../features/dashboard/DashboardPanel';
import { ConnectionsPanel } from '../../features/connections/ConnectionsPanel';
import { NodesPanel } from '../../features/nodes/NodesPanel';
import { RulesPanel } from '../../features/rules/RulesPanel';
import { SubscriptionsPanel } from '../../features/subscriptions/SubscriptionsPanel';
import { InboundsPanel } from '../../features/inbounds/InboundsPanel';
import { LogsPanel } from '../../features/logs/LogsPanel';
import { SettingsPanel } from '../../features/settings/SettingsPanel';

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

/**
 * Mounts the active page only. Pages do not check the route themselves;
 * props for inactive pages are never rendered.
 */
export function PageOutlet({ page, pageProps }) {
  const View = PAGE_VIEWS[page];
  const props = pageProps?.[page];
  if (!View || !props) return null;
  // viewKey remounts a page when its data source changes (History per server).
  const { viewKey, ...viewProps } = props;
  return (
    <main className="content" data-page={page}>
      <View key={viewKey} {...viewProps} />
    </main>
  );
}
