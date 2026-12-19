import { DashboardPanel } from '../dashboard/DashboardPanel';
import { HistoryPanel } from '../accessHistory/HistoryPanel';
import { ConnectionsPanel } from '../connections/ConnectionsPanel';
import { NodesPanel } from '../nodes/NodesPanel';
import { SubscriptionsPanel } from '../subscriptions/SubscriptionsPanel';
import { InboundsPanel } from '../inbounds/InboundsPanel';
import { RulesPanel } from '../rules/RulesPanel';
import { LogsPanel } from '../logs/LogsPanel';
import { SettingsPanel } from '../settings/SettingsPanel';
import { AppModals } from '../modals/AppModals';
import { ProtocolDefinitionsProvider } from '../rules/ProtocolDefinitionsContext';

export function MainPanels({
  historyPanelProps,
  dashboardPanelProps,
  connectionsPanelProps,
  nodesPanelProps,
  subscriptionsPanelProps,
  inboundsPanelProps,
  rulesPanelProps,
  logsPanelProps,
  settingsPanelProps,
  appModalsProps,
  protocolEditorProps
}) {
  return (
    <ProtocolDefinitionsProvider {...protocolEditorProps}>
      <section className="content">
        {historyPanelProps && <HistoryPanel key={historyPanelProps.apiBase} {...historyPanelProps} />}
        <DashboardPanel {...dashboardPanelProps} />
        <ConnectionsPanel {...connectionsPanelProps} />
        <NodesPanel {...nodesPanelProps} />
        <SubscriptionsPanel {...subscriptionsPanelProps} />
        <InboundsPanel {...inboundsPanelProps} />
        <RulesPanel {...rulesPanelProps} />
        <LogsPanel {...logsPanelProps} />
        <SettingsPanel {...settingsPanelProps} />
      </section>
      <AppModals {...appModalsProps} />
    </ProtocolDefinitionsProvider>
  );
}
