import { getSubscriptionUrlDisplay } from '../../dashboardShared';
import { EntityActions, EntityCard } from '../common/EntityCard';
import { PanelHeader, SectionList } from '../common/panelPrimitives';

const toText = (value) => String(value || '').trim();

function SubscriptionList({
  heading,
  addLabel,
  updateTitle,
  emptyMessage,
  target,
  section,
  entries,
  describe,
  updating,
  t,
  onReload,
  onUpdate,
  onToggle,
  openRulesModal,
  openDeleteConfirm
}) {
  return (
    <div className="group-card">
      <div className="group-header">
        <div>
          <h3>{heading}</h3>
          <p className="group-meta">Total {entries.length}</p>
        </div>
        <div className="group-actions">
          <button className="ghost" type="button" onClick={onUpdate} disabled={updating} title={updateTitle}>
            {updating ? t('subscriptionUpdating') : t('subscriptionOneClick')}
          </button>
          <button className="primary" type="button" disabled={!section.ready} onClick={() => openRulesModal(target, 'insert')}>
            {addLabel}
          </button>
        </div>
      </div>
      <SectionList section={section} onRetry={onReload} isEmpty={entries.length === 0} empty={emptyMessage}>
        <div className="entity-list">
          {entries.map((entry, index) => {
            const { title, facts } = describe(entry);
            const url = getSubscriptionUrlDisplay(toText(entry?.url));
            const interval = toText(entry?.interval);
            const cron = toText(entry?.cron || entry?.crontab);
            const disabled = entry?.enabled === false;
            return (
              <EntityCard
                key={`${title}-${index}`}
                index={index + 1}
                title={title}
                tags={[
                  ...facts,
                  interval && `every ${interval}`,
                  cron && `cron ${cron}`,
                  disabled ? 'disabled' : 'enabled'
                ]}
                actions={(
                  <EntityActions
                    label={`${heading.toLowerCase()} entry ${title}`}
                    onDelete={() => openDeleteConfirm(target, index)}
                    onEdit={() => openRulesModal(target, 'edit', { index })}
                  >
                    <button className="ghost" type="button" onClick={() => onToggle(index)}>
                      {disabled ? 'Enable' : 'Disable'}
                    </button>
                    <button className="ghost" type="button" onClick={onUpdate} disabled={updating} title={updateTitle}>
                      {updating ? 'Updating...' : 'Update now'}
                    </button>
                  </EntityActions>
                )}
              >
                <p className="mono">{url || '(no url)'}</p>
              </EntityCard>
            );
          })}
        </div>
      </SectionList>
    </div>
  );
}

export function SubscriptionsPanel({
  t,
  section,
  reloadSection,
  editSection,
  saveSubscriptions,
  clearSubscriptions,
  toggleSubscription,
  updateSubscriptions,
  hotReloadBusy,
  openRulesModal,
  openDeleteConfirm
}) {
  const { inbound, outbounds, databases } = section.value;
  const shared = {
    section,
    t,
    updating: hotReloadBusy,
    onReload: () => reloadSection('subscription'),
    openRulesModal,
    openDeleteConfirm
  };

  return (
    <section className="panel">
      <PanelHeader
        title="Subscriptions"
        actions={(
          <>
            <button className="ghost danger-text" type="button" disabled={!section.ready} onClick={clearSubscriptions}>
              Clear
            </button>
            <button className="primary" type="button" disabled={!section.ready} onClick={saveSubscriptions}>
              Save
            </button>
          </>
        )}
      />

      <div className="settings-inline">
        <div className="control-block">
          <label htmlFor="subscription-inbound">subscription-inbound</label>
          <input
            id="subscription-inbound"
            value={inbound}
            disabled={!section.ready}
            onChange={(event) => editSection('subscription', { inbound: event.target.value })}
            placeholder="(optional) e.g. sub-in"
          />
          <span className="hint">
            When set, subscription fetch/update traffic is routed through Acore (matchable by inboundTag).
          </span>
        </div>
        <div className="control-block">
          <span className="group-meta">config file</span>
          <p className="group-meta mono">{section.path || '(auto)'}</p>
          <span className="hint">
            The UI patches the config file where `subscription` was found (or a fallback config).
          </span>
        </div>
      </div>

      <div className="section-grid">
        <SubscriptionList
          {...shared}
          heading="Outbound subscriptions"
          addLabel="Add outbound subscription"
          updateTitle="Fetch and apply outbound subscription updates."
          emptyMessage="No outbound subscriptions configured."
          target="subscription"
          entries={outbounds}
          describe={(entry) => ({
            title: toText(entry?.name) || '(unnamed)',
            facts: [toText(entry?.format) || 'auto', toText(entry?.insert) || 'tail', toText(entry?.tagPrefix)]
          })}
          onUpdate={() => updateSubscriptions('subscriptionUpdatingOutbounds')}
          onToggle={(index) => toggleSubscription('outbounds', index)}
        />
        <SubscriptionList
          {...shared}
          heading="Database subscriptions"
          addLabel="Add database subscription"
          updateTitle="Fetch and apply database subscription updates."
          emptyMessage="No database subscriptions configured."
          target="subscriptionDatabase"
          entries={databases}
          describe={(entry) => ({ title: toText(entry?.type) || '(no type)', facts: [] })}
          onUpdate={() => updateSubscriptions('subscriptionUpdatingDatabases')}
          onToggle={(index) => toggleSubscription('databases', index)}
        />
      </div>
    </section>
  );
}
