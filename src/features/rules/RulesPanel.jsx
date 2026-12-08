import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EmptyState,
  HeaderSearchInput,
  HotReloadButton,
  PanelHeader
} from '../common/panelPrimitives';
import { getRuleOrderChanges, useSortableRuleList } from '../common/useSortableRuleList';
import {
  FIREWALL_TRIGGER_RULE_TEMPLATE,
  normalizeRuleDestination
} from '../../dashboardShared';
import { EditIcon, TrashIcon } from '../connections/actionIcons';
import { FirewallRulesCard } from '../firewall/FirewallPanel';
import { DynamicRulesCard } from './DynamicRulesCard';
import { RulePreviewWindow } from './RulePreviewWindow';
import { findPreviewRuleIndex } from './rulePreviewApi';

export function RulesPanel({
  page,
  rulesStatus,
  isFailedStatusText,
  configRulesStatus,
  isRoutingDraftNotice,
  ruleSearchQuery,
  setRuleSearchQuery,
  triggerHotReloadFromRules,
  hotReloadBusy,
  openRulesModal,
  configRules,
  configRulesBaseline,
  normalizedRuleSearchQuery,
  filteredRuleEntries,
  configRulesPath,
  loadRulesConfig,
  apiBase,
  hasRuleReLookup,
  highlightRuleCell,
  openDeleteConfirm,
  rulesData,
  reorderRoutingRules,
  combinedFirewall = false,
  firewallProps: incomingFirewallProps
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewButtonRef = useRef(null);
  const ruleListRef = useRef(null);
  const [ruleToReveal, setRuleToReveal] = useState(null);
  const {
    draggedIndex: draggedRuleIndex,
    clearDragState: clearRuleDragState,
    handleDragStart: handleRuleDragStart,
    handleDragOver: handleRuleDragOver,
    handleDragLeave: handleRuleDragLeave,
    handleDrop: handleRuleDrop,
    getDropPositionForIndex
  } = useSortableRuleList({ onReorder: reorderRoutingRules });
  const ruleOrderChanges = useMemo(
    () => getRuleOrderChanges(configRules, configRulesBaseline, isRoutingDraftNotice),
    [configRules, configRulesBaseline, isRoutingDraftNotice]
  );
  const showRules = page === 'rules';
  const showFirewall = page === 'firewall' || (page === 'rules' && combinedFirewall);
  const sharedPage = showRules && showFirewall;
  const firewallProps = incomingFirewallProps || {};
  const panelClassName = [
    'panel',
    'rules',
    showFirewall && !showRules ? 'firewall' : '',
    sharedPage ? 'rules-firewall-shared' : ''
  ].filter(Boolean).join(' ');
  const panelTitle = sharedPage
    ? 'Rules & Firewall'
    : showFirewall
      ? 'Firewall'
      : 'Rule Browser';
  const headerActions = showFirewall && !showRules
    ? (
      <>
      <HeaderSearchInput
        value={firewallProps.firewallSearchQuery}
        setValue={firewallProps.setFirewallSearchQuery}
        placeholder="Search firewall rules..."
        ariaLabel="Search firewall rules"
      />
      <HotReloadButton
        busy={firewallProps.hotReloadBusy}
        onClick={firewallProps.triggerHotReloadFromFirewall}
        draftVisible={firewallProps.hasFirewallDraft}
        draftBusy={firewallProps.discardFirewallDraftBusy}
        onUndoDraft={firewallProps.discardFirewallDraft}
        undoDraftTitle="Discard unsaved firewall draft edits"
      />
      <button className="primary small" onClick={() => openRulesModal('firewallRule', 'insert')}>
        Add firewall rule
      </button>
      <button
        className="primary small"
        onClick={() => openRulesModal(
          'firewallRule',
          'insert',
          -1,
          -1,
          null,
          FIREWALL_TRIGGER_RULE_TEMPLATE
        )}
      >
        Add trigger
      </button>
      </>
    )
    : null;

  useEffect(() => {
    if (!ruleToReveal) return undefined;
    const row = ruleListRef.current?.querySelector(`[data-rule-index="${ruleToReveal.index}"]`);
    if (!row) return undefined;
    let animation;
    const frame = requestAnimationFrame(() => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      row.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'center' });
      row.focus({ preventScroll: true });
      const emphasis = { backgroundColor: 'rgba(65, 125, 220, 0.2)', boxShadow: '0 0 0 3px var(--accent-2)' };
      const normal = { backgroundColor: getComputedStyle(row).backgroundColor, boxShadow: '0 0 0 0 transparent' };
      animation = row.animate(reducedMotion ? [emphasis, emphasis] : [emphasis, normal, emphasis], {
        duration: reducedMotion ? 2400 : 800,
        iterations: reducedMotion ? 1 : 3,
        easing: 'ease-in-out'
      });
      animation.onfinish = () => setRuleToReveal(null);
    });
    return () => {
      cancelAnimationFrame(frame);
      animation?.cancel();
    };
  }, [ruleToReveal]);

  const selectPreviewRule = reference => {
    const index = findPreviewRuleIndex(reference, configRules, configRulesBaseline);
    if (index < 0) return false;
    setRuleSearchQuery('');
    setRuleToReveal({ index });
    setPreviewOpen(false);
    return true;
  };

  if (!showRules && !showFirewall) {
    return null;
  }

  return (
    <section className={panelClassName} style={{ '--delay': '0.18s' }}>
      <div className="rules-sticky-head">
        <PanelHeader
          title={panelTitle}
          actions={headerActions}
        />
      </div>

      <div className={`rules-grid${sharedPage ? ' rules-firewall-grid' : ''}`}>
        {showRules ? (
        <div className="group-card">
          <div className="group-header">
            <div>
              <h3>Routing rules</h3>
              <p className="group-meta">
                Total {configRules.length}
                {normalizedRuleSearchQuery ? ` · Match ${filteredRuleEntries.length}` : ''}
              </p>
              {configRulesPath ? (
                <p className="group-meta mono">Config: {configRulesPath}</p>
              ) : null}
            </div>
            <div className="rules-editor-actions routing-rules-actions">
              <button
                ref={previewButtonRef}
                type="button"
                className="ghost small"
                aria-haspopup="dialog"
                aria-expanded={previewOpen}
                title="Query GeoIP and GeoSite databases by IP address or domain"
                onClick={() => setPreviewOpen(true)}
              >
                IP / Domain lookup
              </button>
              <HeaderSearchInput
                value={ruleSearchQuery}
                setValue={setRuleSearchQuery}
                placeholder="Search routing rules..."
                ariaLabel="Search routing rules"
                className="connections-search routing-rules-search"
              />
              <HotReloadButton
                busy={hotReloadBusy}
                onClick={triggerHotReloadFromRules}
              />
              <button className="primary small" onClick={() => openRulesModal('rule', 'insert')}>
                Add rule
              </button>
              <button className="ghost small" onClick={() => loadRulesConfig(apiBase)}>
                Reload config
              </button>
            </div>
          </div>
          {configRules.length === 0 ? (
            <EmptyState small message="No routing rules configured." />
          ) : filteredRuleEntries.length === 0 ? (
            <EmptyState small message="No matching routing rules." />
          ) : (
            <div ref={ruleListRef} className="rules-list rules-list-sortable">
              {filteredRuleEntries.map(({ rule, index }) => {
                const ruleTag = String(rule.ruleTag || '').trim();
                const key = `rule:${index}:${ruleTag}`;
                const destination = normalizeRuleDestination(rule.destination);
                const outboundTag = String(rule.outboundTag || '').trim();
                const balancerTag = String(rule.balancerTag || '').trim();
                const targetTag = String(rule.targetTag || '').trim();
                const hasReLookup = hasRuleReLookup(rule);

                let effectiveDestination = '';
                let effectiveField = '';
                const ignoredFields = [];
                if (destination.label) {
                  effectiveDestination = destination.label;
                  effectiveField = 'destination';
                  if (outboundTag) ignoredFields.push('outboundTag');
                  if (balancerTag) ignoredFields.push('balancerTag');
                } else if (outboundTag) {
                  effectiveDestination = outboundTag;
                  effectiveField = 'outboundTag';
                  if (balancerTag) ignoredFields.push('balancerTag');
                } else if (balancerTag) {
                  effectiveDestination = balancerTag;
                  effectiveField = 'balancerTag';
                } else if (targetTag) {
                  effectiveDestination = targetTag;
                  effectiveField = 'targetTag';
                }
                const effectiveNote =
                  ignoredFields.length > 0 && effectiveField
                    ? `${effectiveField} wins; ignored: ${ignoredFields.join(', ')}`
                    : '';
                const destinationLabel = effectiveDestination
                  ? `Destination: ${effectiveDestination}`
                  : 'Destination: -';
                const dropPosition = getDropPositionForIndex(index);
                const orderChange = ruleOrderChanges.get(index);
                const dragClassName = [
                  'rule-item',
                  'rule-item-sortable',
                  draggedRuleIndex === index ? 'rule-item-dragging' : '',
                  dropPosition === 'before' ? 'rule-item-drop-before' : '',
                  dropPosition === 'after' ? 'rule-item-drop-after' : ''
                ].filter(Boolean).join(' ');
                return (
                  <div
                    className={dragClassName}
                    data-rule-index={index}
                    tabIndex={-1}
                    key={key}
                    onDragOver={(event) => handleRuleDragOver(event, index)}
                    onDragLeave={() => handleRuleDragLeave(index)}
                    onDrop={(event) => handleRuleDrop(event, index)}
                  >
                    <div className="rule-summary">
                      <div className="rule-main">
                        <div className="rule-title rule-title-routing">
                          <span
                            className={`rule-index rule-drag-handle${orderChange ? ' rule-index-warning' : ''}`}
                            draggable
                            title="Drag to reorder"
                            aria-label={`Drag routing rule ${index + 1}`}
                            onDragStart={(event) => handleRuleDragStart(event, index)}
                            onDragEnd={clearRuleDragState}
                          >
                            {index + 1}
                          </span>
                          {orderChange ? (
                            <span className="rule-index-change" title="Unsaved order change">
                              {orderChange}
                            </span>
                          ) : null}
                          <h4 className="mono">{highlightRuleCell(ruleTag || '(no ruleTag)')}</h4>
                          <span className="rule-destination-inline mono" title={destinationLabel}>
                            {highlightRuleCell(destinationLabel)}
                          </span>
                        </div>
                        {effectiveNote ? (
                          <p className="rule-meta">{highlightRuleCell(`Note: ${effectiveNote}`)}</p>
                        ) : null}
                        {hasReLookup ? (
                          <p className="rule-meta">
                            {highlightRuleCell('Flags:')}
                            <span className="candidate-tags">
                              <span className="candidate-tag">{highlightRuleCell('reLookup=true')}</span>
                            </span>
                          </p>
                        ) : null}
                      </div>
                      <div className="rule-actions">
                        <button
                          className="action-icon-button action-icon-danger"
                          onClick={() => openDeleteConfirm('rule', index)}
                          title="Delete"
                          aria-label={`Delete routing rule ${index + 1}`}
                        >
                          <TrashIcon />
                        </button>
                        <button
                          className="action-icon-button action-icon-edit"
                          onClick={() => openRulesModal('rule', 'edit', index, index, rule)}
                          title="Edit"
                          aria-label={`Edit routing rule ${index + 1}`}
                        >
                          <EditIcon />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        ) : null}

        {showFirewall ? (
          <div className="rules-firewall-column">
            <DynamicRulesCard
              rulesData={rulesData}
              openRulesModal={openRulesModal}
            />
            <FirewallRulesCard {...firewallProps} embedded={sharedPage} />
          </div>
        ) : null}
      </div>
      {showRules && rulesData.updatedAt ? (
        <div className="rules-footer">Updated {rulesData.updatedAt}</div>
      ) : null}
      {showRules && <RulePreviewWindow open={previewOpen} apiBase={apiBase} onSelectRule={selectPreviewRule} onClose={() => {
        setPreviewOpen(false);
        previewButtonRef.current?.focus();
      }} />}
    </section>
  );
}
