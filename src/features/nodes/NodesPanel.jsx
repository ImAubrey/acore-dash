import { useMemo, useState } from 'react';
import { formatDelay } from '../../dashboardShared';
import { joinClassNames } from '../common/classNames.js';
import { Dialog } from '../common/Dialog';
import { EntityActions, EntityCard, TrafficBadge } from '../common/EntityCard';
import { DraftUndoButton, EmptyState, PanelHeader, SectionList } from '../common/panelPrimitives';
import { ChildrenIcon } from '../connections/actionIcons';
import { useTagTraffic } from '../connections/tagTraffic';
import { listDisplayOutbounds } from './displayOutbounds';
import { tcpDialScope, tcpRaceSetting } from './outboundVisualHelpers';
import { mergePolicyGroups } from './policyGroups';

function DelayPill({ status }) {
  if (!status) return <span className="status-pill idle">no status</span>;
  return (
    <span className={`status-pill ${status.alive ? 'up' : 'down'}`}>
      {status.alive ? formatDelay(status.delay) : 'down'}
    </span>
  );
}

/** The state of an NTP outbound, whose core measures the clock instead of a delay test. */
const readClock = (runtime) => (runtime?.ntp && !runtime.ntp.legacy ? runtime.ntp : null);

function ClockStatus({ clock, zh }) {
  const egress = clock.egress || '—';
  const answers = clock.generated || 0;
  let sync = zh ? '系统同步关闭' : 'system sync off';
  if (clock.systemSyncWarning) sync = zh ? '系统同步未生效' : 'system sync not in effect';
  else if (clock.systemSyncActive) sync = zh ? '系统同步中' : 'system sync on';
  else if (clock.systemSync) sync = zh ? '等待系统同步' : 'waiting for system sync';
  const offset = clock.synchronized
    ? `${((clock.offsetUs || 0) / 1000).toFixed(2)} ms`
    : (zh ? '时源未同步' : 'source not in sync');
  return (
    <>
      <p title={`${clock.address}:${clock.port} · ${egress}`}>NTS · {clock.address} · {egress}</p>
      <p title={clock.systemSyncWarning || undefined}>
        {sync} · {offset} · {zh ? `${answers} 次应答` : `${answers} answers`}
      </p>
    </>
  );
}

function OutboundCard({ item, index, zh, runtime, status, stats, onInfo, onDelete, onEdit, onShowChildren }) {
  const { outbound, tag, children, isChild } = item;
  const dialScope = tcpDialScope(outbound);
  const clock = readClock(runtime);
  const managed = String(outbound?.managed || '').trim();
  const label = `outbound ${tag || index}`;
  return (
    <EntityCard
      index={index}
      badge={<DelayPill status={status} />}
      title={tag || '(no tag)'}
      titleExtra={children.length > 0 ? (
        <button
          className="action-icon-button"
          type="button"
          title={`Show ${children.length} children`}
          aria-label={`Show ${children.length} children for ${label}`}
          onClick={onShowChildren}
        >
          <ChildrenIcon />
        </button>
      ) : null}
      tags={[
        !outbound && 'runtime',
        managed && { text: 'managed', title: `managed: ${managed}`, className: 'managed-pill' }
      ]}
      actions={(
        <EntityActions
          label={label}
          onInfo={onInfo}
          onDelete={isChild || item.configIndex < 0 ? null : onDelete}
          onEdit={isChild || item.configIndex < 0 ? null : onEdit}
        >
          <TrafficBadge stats={stats} />
        </EntityActions>
      )}
    >
      {clock ? <ClockStatus clock={clock} zh={zh} /> : (
        <p>
          {outbound?.protocol || runtime?.type || 'unknown'}
          {dialScope === 'axpath' ? ' · AXPath' : null}
          {dialScope && dialScope !== 'axpath' ? ` · ${zh ? 'TCP 竞速' : 'TCP race'} ${tcpRaceSetting(outbound, zh)}` : null}
        </p>
      )}
    </EntityCard>
  );
}

const LANES = [
  { role: 'primary', en: 'Primary', zh: '主选' },
  { role: 'backup', en: 'Backup', zh: '备选' },
  { role: '', en: '', zh: '' }
];

/** What the group sends traffic to, down to the outbound at the end of nested groups. */
const describeCurrent = (inUse, group, zh) => {
  if (inUse.length > 1) return zh ? `${inUse.length} 个节点分担` : `shared by ${inUse.length} nodes`;
  const end = String(group.currentTarget || '').trim();
  const [first = ''] = inUse;
  if (first && end && first !== end) return `${first} → ${end}`;
  return first || group.overrideTarget || end || 'auto';
};

function PolicyGroup({ group, zh, groupHelpers, selections, statusByTag, onClear, onSelect, onDelete, onEdit }) {
  const { getCandidateRole, getCandidatesInUse, getGroupCandidates, getGroupModeLabel, isManualGroup } = groupHelpers;
  const tag = String(group.tag || '').trim();
  const candidates = getGroupCandidates(group);
  const override = group.overrideTarget;
  const wanted = selections[tag] || override;
  const selected = isManualGroup(group) ? (candidates.includes(wanted) ? wanted : candidates[0] || '') : '';
  const inUse = getCandidatesInUse(group, candidates, selected);
  const lanes = LANES
    .map((lane) => ({ ...lane, tags: candidates.filter((candidate) => getCandidateRole(group, candidate) === lane.role) }))
    .filter((lane) => lane.tags.length > 0);

  return (
    <div className="rule-item policy-item">
      <div className="group-header">
        <div>
          <h4>{tag || '(no tag)'}</h4>
          <p className="group-meta">Mode: {override ? 'override' : getGroupModeLabel(group)} | Current: {describeCurrent(inUse, group, zh)}</p>
          {group.configOnly ? <p className="group-meta">Configured balancer, not reported by runtime.</p> : null}
          {group.error ? <p className="group-error">{group.error}</p> : null}
        </div>
        <EntityActions
          label={`policy group ${tag || group.configIndex + 1}`}
          onDelete={group.configIndex >= 0 ? onDelete : null}
          onEdit={group.configIndex >= 0 ? onEdit : null}
        >
          {override ? (
            <button className="ghost" type="button" title="Clear manual override" disabled={Boolean(group.error)} onClick={onClear}>
              Auto
            </button>
          ) : null}
        </EntityActions>
      </div>
      {candidates.length === 0 ? (
        <EmptyState message="No candidates detected for this balancer." />
      ) : (
        <div className="policy-lanes">
          {lanes.map((lane) => (
            <div
              key={lane.role}
              className={joinClassNames('policy-lane', lane.role && `is-${lane.role}`)}
              role="group"
              aria-label={lane.role ? (zh ? lane.zh : lane.en) : tag}
            >
              {lane.role ? <span className="policy-lane-label" aria-hidden="true">{zh ? lane.zh : lane.en}</span> : null}
              <div className="chip-grid">
                {lane.tags.map((candidate) => {
                  const active = inUse.includes(candidate);
                  return (
                    <button
                      key={candidate}
                      type="button"
                      className={joinClassNames('chip', active && 'active')}
                      aria-pressed={active}
                      disabled={Boolean(group.error)}
                      onClick={() => onSelect(candidate)}
                    >
                      <span className="chip-label">{candidate}</span>
                      {statusByTag[candidate] ? <DelayPill status={statusByTag[candidate]} /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NodesPanel({
  uiLanguage,
  sections,
  reloadSection,
  connections,
  outbounds,
  groups,
  statusByTag,
  groupHelpers,
  groupSelections,
  clearGroupOverride,
  selectGroupTarget,
  refreshNodes,
  delayTest,
  startDelayTest,
  discardRoutingDraft,
  openRulesModal,
  openDeleteConfirm,
  openInfoModal
}) {
  const zh = uiLanguage === 'zh';
  const { routing, outbounds: configured } = sections;
  const [parentKey, setParentKey] = useState('');
  const trafficByTag = useTagTraffic(connections, 'outboundTag');
  const policyGroups = useMemo(() => mergePolicyGroups(groups, routing.value.balancers), [groups, routing.value.balancers]);
  const items = useMemo(() => listDisplayOutbounds(configured.value.outbounds, outbounds), [configured.value.outbounds, outbounds]);
  const runtimeByTag = useMemo(() => new Map(outbounds.map((outbound) => [outbound?.tag, outbound])), [outbounds]);
  const parent = items.find((item) => item.key === parentKey && item.children.length > 0);

  const renderOutbound = (item, index) => {
    const { tag, configIndex, outbound } = item;
    const runtime = runtimeByTag.get(tag) || null;
    const clock = readClock(runtime);
    const status = clock
      ? { alive: clock.synchronized, delay: Math.max(1, Math.round((clock.rttUs || 0) / 1000)) }
      : statusByTag[tag] || null;
    return (
      <OutboundCard
        key={item.key}
        item={item}
        index={index}
        zh={zh}
        runtime={runtime}
        status={status}
        stats={trafficByTag.get(tag)}
        onInfo={() => openInfoModal(`Outbound: ${tag || '(no tag)'}`, { tag, runtime, status, config: outbound })}
        onDelete={() => openDeleteConfirm('outbound', configIndex)}
        onEdit={() => openRulesModal('outbound', 'edit', { index: configIndex })}
        onShowChildren={() => setParentKey(item.key)}
      />
    );
  };

  return (
    <section className="panel">
      <PanelHeader
        title="Nodes & Policies"
        actions={<button className="ghost" type="button" onClick={refreshNodes}>Refresh</button>}
      />

      <div className="section-grid">
        <div className="group-card">
          <div className="group-header">
            <div>
              <h3>Policy groups</h3>
              <p className="group-meta">Total {policyGroups.length}</p>
            </div>
            <div className="group-actions">
              <DraftUndoButton section={routing} onDiscard={discardRoutingDraft} />
              <button className="primary" type="button" disabled={!routing.ready} onClick={() => openRulesModal('balancer', 'insert')}>
                Add policy group
              </button>
            </div>
          </div>
          <SectionList
            section={policyGroups.length > 0 ? { ready: true } : routing}
            onRetry={() => reloadSection('routing')}
            isEmpty={policyGroups.length === 0}
            empty="No policy groups configured. Add one here or configure BALANCER_TAGS in Settings."
          >
            <div className="entity-list">
              {policyGroups.map((group, index) => (
                <PolicyGroup
                  key={group.tag || index}
                  group={group}
                  zh={zh}
                  groupHelpers={groupHelpers}
                  selections={groupSelections}
                  statusByTag={statusByTag}
                  onClear={() => clearGroupOverride(group)}
                  onSelect={(target) => selectGroupTarget(group, target)}
                  onDelete={() => openDeleteConfirm('balancer', group.configIndex)}
                  onEdit={() => openRulesModal('balancer', 'edit', { index: group.configIndex })}
                />
              ))}
            </div>
          </SectionList>
        </div>

        <div className="group-card">
          <div className="group-header">
            <div>
              <h3>All outbounds</h3>
              {configured.path ? <p className="group-meta mono">Config: {configured.path}</p> : null}
            </div>
            <div className="group-actions">
              <button className="ghost" type="button" onClick={startDelayTest} disabled={delayTest.cooldown > 0 || delayTest.busy}>
                {delayTest.cooldown > 0 ? `Latency test (${delayTest.cooldown}s)` : 'Latency test'}
              </button>
              <button className="primary" type="button" disabled={!configured.ready} onClick={() => openRulesModal('outbound', 'insert')}>
                Add outbound
              </button>
            </div>
          </div>
          <SectionList
            section={configured.error && items.length > 0 ? { ready: true } : configured}
            onRetry={() => reloadSection('outbounds')}
            isEmpty={items.length === 0}
            empty="No outbounds configured."
          >
            <div className="entity-list">
              {items.map((item) => renderOutbound(item, item.outbound ? item.configIndex + 1 : 'R'))}
            </div>
          </SectionList>
        </div>
      </div>

      {parent ? (
        <Dialog
          title={`${parent.tag} children`}
          description={`${parent.children.length} expanded outbounds`}
          dismissible
          onClose={() => setParentKey('')}
        >
          <div className="entity-list">
            {parent.children.map((child, index) => renderOutbound(child, index + 1))}
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}
