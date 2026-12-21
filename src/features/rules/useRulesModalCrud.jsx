import { parseConfigJson } from '../common/configJson.js';
import {
  RULE_TEMPLATE,
  BALANCER_TEMPLATE,
  OUTBOUND_TEMPLATE,
  INBOUND_TEMPLATE,
  FIREWALL_RULE_TEMPLATE,
  SUBSCRIPTION_OUTBOUND_TEMPLATE,
  SUBSCRIPTION_DATABASE_TEMPLATE,
  formatJson,
  formatJsonText,
  isFailedStatusText,
  clearTimeoutRef,
  scheduleModalClose,
  getSubscriptionUrlDisplay,
  fetchJson,
  FIREWALL_ACTION_LABELS,
  getFirewallRuleList,
  getFirewallRuleTitle,
  normalizeFirewallConfig,
  normalizeFirewallRule,
  normalizeRuleDestination
} from '../../dashboardShared';
import { moveListItemByDrop } from '../common/useSortableRuleList';
import { validateFirewallTrigger } from './dynamicRules';

export function useRulesModalCrud({
  apiBase,
  notify,
  markHotReloadPending,
  configRules,
  setConfigRules,
  configBalancers,
  setConfigBalancers,
  configFirewall,
  setConfigFirewall,
  configInbounds,
  setConfigInbounds,
  configOutbounds,
  setConfigOutbounds,
  configSubscriptionInbound,
  setConfigSubscriptionInbound,
  configSubscriptionOutbounds,
  setConfigSubscriptionOutbounds,
  configSubscriptionDatabases,
  setConfigSubscriptionDatabases,
  configSubscriptionFull,
  setConfigSubscriptionFull,
  configRulesPath,
  configFirewallPath,
  configOutboundsPath,
  configInboundsPath,
  setConfigRulesStatus,
  setConfigFirewallStatus,
  setConfigOutboundsStatus,
  setConfigInboundsStatus,
  setConfigSubscriptionStatus,
  buildSubscriptionPatch,
  writeSubscriptionConfig,
  stageRoutingDraft,
  stageFirewallDraft,
  fetchRules,
  rulesModalOpen,
  setRulesModalOpen,
  rulesModalVisible,
  setRulesModalVisible,
  rulesModalClosing,
  setRulesModalClosing,
  rulesModalMode,
  setRulesModalMode,
  rulesModalTarget,
  setRulesModalTarget,
  rulesModalIndex,
  setRulesModalIndex,
  rulesModalText,
  setRulesModalText,
  rulesModalStatus,
  setRulesModalStatus,
  rulesModalInsertAfter,
  setRulesModalInsertAfter,
  rulesModalSaving,
  setRulesModalSaving,
  rulesModalCloseTimerRef,
  deleteConfirmOpen,
  setDeleteConfirmOpen,
  deleteConfirmVisible,
  setDeleteConfirmVisible,
  deleteConfirmClosing,
  setDeleteConfirmClosing,
  deleteConfirmBusy,
  setDeleteConfirmBusy,
  deleteConfirmTarget,
  setDeleteConfirmTarget,
  deleteConfirmIndex,
  setDeleteConfirmIndex,
  setDeleteConfirmLabel,
  deleteConfirmCloseTimerRef
}) {
  const announce = (target, message, tone = 'success') => {
    notify?.({ channel: `config-${target}`, message, tone });
  };

  const setConfigStatus = (target, message) => {
    if (target === 'firewallRule') {
      setConfigFirewallStatus(message);
    } else if (target === 'outbound') {
      setConfigOutboundsStatus(message);
    } else if (target === 'inbound') {
      setConfigInboundsStatus(message);
    } else if (target === 'subscription' || target === 'subscriptionDatabase') {
      setConfigSubscriptionStatus(message);
    } else {
      setConfigRulesStatus(message);
    }
  };

  const getRuleLabel = (rule, index) => {
    const destination = normalizeRuleDestination(rule?.destination).label;
    const tag = String(rule?.ruleTag || '').trim()
      || destination
      || String(rule?.outboundTag || '').trim()
      || String(rule?.balancerTag || '').trim();
    if (tag) {
      return `${index + 1}. ${tag}`;
    }
    return `${index + 1}. rule`;
  };

  const getBalancerLabel = (balancer, index) => {
    const tag = balancer?.tag || '';
    if (tag) {
      return `${index + 1}. ${tag}`;
    }
    return `${index + 1}. balancer`;
  };

  const getOutboundLabel = (outbound, index) => {
    const tag = outbound?.tag || '';
    if (tag) {
      return `${index + 1}. ${tag}`;
    }
    return `${index + 1}. outbound`;
  };

  const getInboundLabel = (inbound, index) => {
    const tag = String(inbound?.tag || '').trim();
    const protocol = String(inbound?.protocol || '').trim();
    if (tag) {
      return `${index + 1}. ${tag}`;
    }
    if (protocol) {
      return `${index + 1}. ${protocol}`;
    }
    return `${index + 1}. inbound`;
  };

  const getSubscriptionLabel = (subscription, index) => {
    const name = String(subscription?.name || '').trim();
    const url = String(subscription?.url || '').trim();
    const displayUrl = getSubscriptionUrlDisplay(url);
    if (name) {
      return `${index + 1}. ${name}`;
    }
    if (displayUrl) {
      return `${index + 1}. ${displayUrl}`;
    }
    return `${index + 1}. subscription`;
  };

  const getSubscriptionDatabaseLabel = (database, index) => {
    const type = String(database?.type || '').trim();
    const url = String(database?.url || '').trim();
    const displayUrl = getSubscriptionUrlDisplay(url);
    if (type) {
      return `${index + 1}. ${type}`;
    }
    if (displayUrl) {
      return `${index + 1}. ${displayUrl}`;
    }
    return `${index + 1}. database`;
  };

  const getFirewallRuleLabel = (rule, index) => {
    return `${index + 1}. ${getFirewallRuleTitle(rule, index, { numberedFallback: false })}`;
  };

  const openRulesModal = (
    target,
    mode,
    index = -1,
    afterIndex = -1,
    item = null,
    templateOverride = null
  ) => {
    const normalizedAfter = Number.isFinite(Number(afterIndex)) ? Number(afterIndex) : -1;
    const template = target === 'rule'
      ? RULE_TEMPLATE
      : target === 'balancer'
        ? BALANCER_TEMPLATE
        : target === 'firewallRule'
          ? FIREWALL_RULE_TEMPLATE
        : target === 'inbound'
          ? INBOUND_TEMPLATE
          : target === 'subscription'
            ? SUBSCRIPTION_OUTBOUND_TEMPLATE
            : target === 'subscriptionDatabase'
              ? SUBSCRIPTION_DATABASE_TEMPLATE
              : OUTBOUND_TEMPLATE;
    clearTimeoutRef(rulesModalCloseTimerRef);
    setRulesModalVisible(true);
    setRulesModalClosing(false);
    setRulesModalTarget(target);
    setRulesModalMode(mode);
    setRulesModalIndex(mode === 'edit' ? index : -1);
    setRulesModalInsertAfter(mode === 'edit' ? index : normalizedAfter);
    const insertTemplate = templateOverride
      && typeof templateOverride === 'object'
      && !Array.isArray(templateOverride)
      ? templateOverride
      : template;
    setRulesModalText(formatJson(mode === 'edit' ? (item || {}) : insertTemplate));
    setRulesModalStatus('');
    setRulesModalOpen(true);
  };

  const openDeleteConfirm = (target, index) => {
    if (deleteConfirmBusy) return;
    const items = target === 'rule'
      ? (Array.isArray(configRules) ? configRules : [])
      : target === 'balancer'
        ? (Array.isArray(configBalancers) ? configBalancers : [])
        : target === 'firewallRule'
          ? getFirewallRuleList(configFirewall)
        : target === 'inbound'
          ? (Array.isArray(configInbounds) ? configInbounds : [])
          : target === 'subscription'
            ? (Array.isArray(configSubscriptionOutbounds) ? configSubscriptionOutbounds : [])
            : target === 'subscriptionDatabase'
              ? (Array.isArray(configSubscriptionDatabases) ? configSubscriptionDatabases : [])
              : (Array.isArray(configOutbounds) ? configOutbounds : []);
    if (index < 0 || index >= items.length) {
      setConfigStatus(target, `Delete failed: ${target} index out of range.`);
      announce(target, `Delete failed: ${target} index out of range.`, 'error');
      return;
    }
    const label = target === 'rule'
      ? getRuleLabel(items[index], index)
      : target === 'balancer'
        ? getBalancerLabel(items[index], index)
        : target === 'firewallRule'
          ? getFirewallRuleLabel(items[index], index)
        : target === 'inbound'
          ? getInboundLabel(items[index], index)
          : target === 'subscription'
            ? getSubscriptionLabel(items[index], index)
            : target === 'subscriptionDatabase'
              ? getSubscriptionDatabaseLabel(items[index], index)
              : getOutboundLabel(items[index], index);
    clearTimeoutRef(deleteConfirmCloseTimerRef);
    setDeleteConfirmTarget(target);
    setDeleteConfirmIndex(index);
    setDeleteConfirmLabel(label);
    setDeleteConfirmVisible(true);
    setDeleteConfirmClosing(false);
    setDeleteConfirmOpen(true);
  };

  const closeDeleteConfirm = () => {
    if (deleteConfirmClosing) return false;
    scheduleModalClose(
      deleteConfirmCloseTimerRef,
      setDeleteConfirmOpen,
      setDeleteConfirmVisible,
      setDeleteConfirmClosing
    );
    return true;
  };

  const deleteConfigItem = async (target, index) => {
    const nextItems = target === 'rule'
      ? (Array.isArray(configRules) ? [...configRules] : [])
      : target === 'balancer'
        ? (Array.isArray(configBalancers) ? [...configBalancers] : [])
        : target === 'firewallRule'
          ? [...getFirewallRuleList(configFirewall)]
        : target === 'inbound'
          ? (Array.isArray(configInbounds) ? [...configInbounds] : [])
          : target === 'subscription'
            ? (Array.isArray(configSubscriptionOutbounds) ? [...configSubscriptionOutbounds] : [])
            : target === 'subscriptionDatabase'
              ? (Array.isArray(configSubscriptionDatabases) ? [...configSubscriptionDatabases] : [])
              : (Array.isArray(configOutbounds) ? [...configOutbounds] : []);
    if (index < 0 || index >= nextItems.length) {
      setConfigStatus(target, `Delete failed: ${target} index out of range.`);
      announce(target, `Delete failed: ${target} index out of range.`, 'error');
      return;
    }
    nextItems.splice(index, 1);
    if (target === 'rule' || target === 'balancer' || target === 'firewallRule') {
      if (target === 'rule') {
        setConfigRules(nextItems);
        stageRoutingDraft(nextItems, configBalancers);
      } else if (target === 'balancer') {
        setConfigBalancers(nextItems);
        stageRoutingDraft(configRules, nextItems);
      } else {
        const nextFirewall = normalizeFirewallConfig({
          ...(configFirewall && typeof configFirewall === 'object' ? configFirewall : {}),
          rules: nextItems
        });
        setConfigFirewall(nextFirewall);
        stageFirewallDraft(nextFirewall);
      }
      announce(target, `${target === 'firewallRule' ? 'Firewall rule' : target === 'rule' ? 'Rule' : 'Balancer'} deleted locally. Hot reload core to apply.`);
      return;
    }
    announce(target, 'Deleting config entry...', 'progress');
    try {
      if (target === 'subscription' || target === 'subscriptionDatabase') {
        const nextOutbounds = target === 'subscription'
          ? nextItems
          : (Array.isArray(configSubscriptionOutbounds) ? [...configSubscriptionOutbounds] : []);
        const nextDatabases = target === 'subscriptionDatabase'
          ? nextItems
          : (Array.isArray(configSubscriptionDatabases) ? [...configSubscriptionDatabases] : []);
        const subscription = buildSubscriptionPatch({
          inbound: configSubscriptionInbound,
          outbounds: nextOutbounds,
          databases: nextDatabases,
          full: configSubscriptionFull
        });
        await writeSubscriptionConfig(subscription);
        setConfigSubscriptionOutbounds(nextOutbounds);
        setConfigSubscriptionDatabases(nextDatabases);
        if (!subscription) {
          setConfigSubscriptionInbound('');
          setConfigSubscriptionFull([]);
        }
        const label = target === 'subscriptionDatabase' ? 'subscription database' : 'subscription outbound';
        setConfigSubscriptionStatus(`${label} deleted. Hot reload core to apply.`);
        announce(target, `${label} deleted. Hot reload core to apply.`);
        return;
      }
      const endpoint = target === 'outbound'
        ? 'outbounds'
        : target === 'inbound'
          ? 'inbounds'
          : 'routing';
      const body =
        target === 'rule'
          ? { rules: nextItems }
          : target === 'balancer'
            ? { balancers: nextItems }
            : target === 'inbound'
              ? { inbounds: nextItems }
              : { outbounds: nextItems };
      const path = target === 'outbound'
        ? configOutboundsPath
        : target === 'inbound'
          ? configInboundsPath
          : configRulesPath;
      await fetchJson(`${apiBase}/config/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(target === 'outbound' || target === 'inbound' ? body : { routing: body }),
          path: path || undefined
        })
      });
      if (target === 'rule') {
        setConfigRules(nextItems);
      } else if (target === 'balancer') {
        setConfigBalancers(nextItems);
      } else if (target === 'inbound') {
        setConfigInbounds(nextItems);
      } else {
        setConfigOutbounds(nextItems);
      }
      markHotReloadPending?.('all', apiBase);
      setConfigStatus(target, `${target} deleted. Hot reload core to apply.`);
      announce(target, `${target} deleted. Hot reload core to apply.`);
      if (target === 'rule' || target === 'balancer') {
        fetchRules(apiBase).catch(() => {});
      }
    } catch (err) {
      setConfigStatus(target, `Delete failed: ${err.message}`);
      announce(target, `Delete failed: ${err.message}`, 'error');
    }
  };

  const confirmDelete = async () => {
    if (deleteConfirmBusy) return;
    const target = deleteConfirmTarget;
    const index = deleteConfirmIndex;
    if (!target || index < 0) return;
    setDeleteConfirmBusy(true);
    if (!closeDeleteConfirm()) {
      setDeleteConfirmBusy(false);
      return;
    }
    try {
      await deleteConfigItem(target, index);
    } finally {
      setDeleteConfirmBusy(false);
    }
  };

  const reorderRoutingRules = (fromIndex, targetIndex, position = 'before') => {
    const result = moveListItemByDrop(configRules, fromIndex, targetIndex, position);
    if (result.error) {
      setConfigRulesStatus('Reorder failed: rule index out of range.');
      return;
    }
    if (!result.changed) {
      return;
    }
    setConfigRules(result.items);
    stageRoutingDraft(result.items, configBalancers);
  };

  const reorderFirewallRules = (fromIndex, targetIndex, position = 'before') => {
    const firewallRules = getFirewallRuleList(configFirewall);
    const result = moveListItemByDrop(firewallRules, fromIndex, targetIndex, position);
    if (result.error) {
      setConfigFirewallStatus('Reorder failed: firewall rule index out of range.');
      return;
    }
    if (!result.changed) {
      return;
    }
    const nextFirewall = normalizeFirewallConfig({
      ...(configFirewall && typeof configFirewall === 'object' ? configFirewall : {}),
      rules: result.items
    });
    setConfigFirewall(nextFirewall);
    stageFirewallDraft(nextFirewall);
  };

  const toggleFirewallRuleEnabled = (index, enabled) => {
    const firewallRules = getFirewallRuleList(configFirewall);
    if (!Number.isInteger(index) || index < 0 || index >= firewallRules.length) {
      setConfigFirewallStatus('Toggle failed: firewall rule index out of range.');
      return;
    }
    const nextRules = [...firewallRules];
    const current = nextRules[index] && typeof nextRules[index] === 'object' ? nextRules[index] : {};
    const nextRule = { ...current };
    if (enabled) delete nextRule.enable;
    else nextRule.enable = false;
    nextRules[index] = nextRule;
    const nextFirewall = normalizeFirewallConfig({
      ...(configFirewall && typeof configFirewall === 'object' ? configFirewall : {}),
      rules: nextRules
    });
    setConfigFirewall(nextFirewall);
    stageFirewallDraft(nextFirewall);
  };

  const closeRulesModal = (options = {}) => {
    const { force = false } = options;
    if (rulesModalSaving && !force) return;
    if (rulesModalClosing) return;
    setRulesModalStatus('');
    scheduleModalClose(
      rulesModalCloseTimerRef,
      setRulesModalOpen,
      setRulesModalVisible,
      setRulesModalClosing
    );
  };

  const formatRulesModalJson = async () => {
    try {
      const next = await formatJsonText(rulesModalText);
      setRulesModalText(current => current === rulesModalText ? next : current);
      if (rulesModalStatus && !isFailedStatusText(rulesModalStatus)) {
        setRulesModalStatus('');
      }
    } catch (err) {
      setRulesModalStatus(`Invalid JSON5: ${err.message}`);
    }
  };

  const saveRulesModal = async () => {
    if (rulesModalSaving) return;
    let parsed;
    try {
      parsed = parseConfigJson(rulesModalText);
    } catch (err) {
      setRulesModalStatus(`Invalid JSON5: ${err.message}`);
      return;
    }

    const target = rulesModalTarget;
    const targetLabel = target === 'rule'
      ? 'Rule'
      : target === 'balancer'
        ? 'Balancer'
        : target === 'firewallRule'
          ? 'Firewall rule'
        : target === 'inbound'
          ? 'Inbound'
          : target === 'subscription'
            ? 'Subscription outbound'
            : target === 'subscriptionDatabase'
              ? 'Subscription database'
              : 'Outbound';
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      setRulesModalStatus(`${targetLabel} must be a JSON object.`);
      return;
    }

    if (target === 'rule') {
      const targetTagRaw = parsed.targetTag;
      if (targetTagRaw !== undefined && targetTagRaw !== null) {
        if (typeof targetTagRaw !== 'string') {
          setRulesModalStatus('targetTag must be a string.');
          return;
        }
        const targetTag = targetTagRaw.trim();
        const destinationInfo = normalizeRuleDestination(parsed.destination);
        if (!destinationInfo.isValid) {
          setRulesModalStatus(destinationInfo.error);
          return;
        }
        const outboundTag = typeof parsed.outboundTag === 'string' ? parsed.outboundTag.trim() : '';
        const balancerTag = typeof parsed.balancerTag === 'string' ? parsed.balancerTag.trim() : '';
        if (!destinationInfo.hasTarget && !outboundTag && !balancerTag && targetTag) {
          parsed.destination = targetTag;
        }
        delete parsed.targetTag;
      }

      const ruleTagRaw = parsed.ruleTag;
      const destinationRaw = parsed.destination;
      const outboundTagRaw = parsed.outboundTag;
      const balancerTagRaw = parsed.balancerTag;

      if (ruleTagRaw !== undefined && ruleTagRaw !== null && typeof ruleTagRaw !== 'string') {
        setRulesModalStatus('ruleTag must be a string.');
        return;
      }
      const destinationInfo = normalizeRuleDestination(destinationRaw);
      if (!destinationInfo.isValid) {
        setRulesModalStatus(destinationInfo.error);
        return;
      }
      if (destinationInfo.isObject && !destinationInfo.hasTarget) {
        setRulesModalStatus('destination.tag is required when destination is an object.');
        return;
      }
      if (outboundTagRaw !== undefined && outboundTagRaw !== null && typeof outboundTagRaw !== 'string') {
        setRulesModalStatus('outboundTag must be a string.');
        return;
      }
      if (balancerTagRaw !== undefined && balancerTagRaw !== null && typeof balancerTagRaw !== 'string') {
        setRulesModalStatus('balancerTag must be a string.');
        return;
      }

      const ruleTag = String(ruleTagRaw || '').trim();
      const outboundTag = String(outboundTagRaw || '').trim();
      const balancerTag = String(balancerTagRaw || '').trim();

      if (ruleTag.startsWith('!')) {
        setRulesModalStatus("ruleTag must not start with '!'.");
        return;
      }

      const targetCount = (destinationInfo.hasTarget ? 1 : 0) + (outboundTag ? 1 : 0) + (balancerTag ? 1 : 0);
      if (targetCount > 1) {
        setRulesModalStatus('Use only one of destination/outboundTag/balancerTag (destination recommended).');
        return;
      }
      if (targetCount === 0 && !ruleTag) {
        setRulesModalStatus('Rule with no destination/outboundTag/balancerTag must set ruleTag.');
        return;
      }
    }

    if (target === 'subscription') {
      const urlRaw = parsed.url;
      if (urlRaw !== undefined && urlRaw !== null && typeof urlRaw !== 'string') {
        setRulesModalStatus('url must be a string.');
        return;
      }
      const url = String(urlRaw || '').trim();
      if (!url) {
        setRulesModalStatus('url is required.');
        return;
      }
      const enabledRaw = parsed.enabled;
      if (enabledRaw !== undefined && enabledRaw !== null && typeof enabledRaw !== 'boolean') {
        setRulesModalStatus('enabled must be a boolean.');
        return;
      }
      const nameRaw = parsed.name;
      if (nameRaw !== undefined && nameRaw !== null && typeof nameRaw !== 'string') {
        setRulesModalStatus('name must be a string.');
        return;
      }
      const formatRaw = parsed.format;
      if (formatRaw !== undefined && formatRaw !== null && typeof formatRaw !== 'string') {
        setRulesModalStatus('format must be a string.');
        return;
      }
      const tagPrefixRaw = parsed.tagPrefix;
      if (tagPrefixRaw !== undefined && tagPrefixRaw !== null && typeof tagPrefixRaw !== 'string') {
        setRulesModalStatus('tagPrefix must be a string.');
        return;
      }
      const insertRaw = parsed.insert;
      if (insertRaw !== undefined && insertRaw !== null && typeof insertRaw !== 'string') {
        setRulesModalStatus('insert must be a string.');
        return;
      }

      const intervalRaw = parsed.interval;
      if (intervalRaw !== undefined && intervalRaw !== null) {
        if (typeof intervalRaw !== 'string') {
          setRulesModalStatus('interval must be a string.');
          return;
        }
        const interval = intervalRaw.trim();
        if (!interval) {
          delete parsed.interval;
        } else {
          parsed.interval = interval;
        }
      }

      const cronRaw = parsed.cron;
      if (cronRaw !== undefined && cronRaw !== null) {
        if (typeof cronRaw !== 'string') {
          setRulesModalStatus('cron must be a string.');
          return;
        }
        const cron = cronRaw.trim();
        if (!cron) {
          delete parsed.cron;
        } else {
          parsed.cron = cron;
        }
      }

      const crontabRaw = parsed.crontab;
      if (crontabRaw !== undefined && crontabRaw !== null) {
        if (typeof crontabRaw !== 'string') {
          setRulesModalStatus('crontab must be a string.');
          return;
        }
        const crontab = crontabRaw.trim();
        if (!crontab) {
          delete parsed.crontab;
        } else {
          parsed.crontab = crontab;
        }
      }

      const interval = String(parsed.interval || '').trim();
      const cronExpr = String(parsed.cron || parsed.crontab || '').trim();
      if (interval && cronExpr) {
        setRulesModalStatus('interval and cron/crontab cannot both be set.');
        return;
      }
    }

    if (target === 'subscriptionDatabase') {
      const typeRaw = parsed.type;
      if (typeRaw !== undefined && typeRaw !== null && typeof typeRaw !== 'string') {
        setRulesModalStatus('type must be a string.');
        return;
      }
      const type = String(typeRaw || '').trim().toLowerCase();
      if (!type) {
        setRulesModalStatus('type is required.');
        return;
      }
      if (type !== 'geoip' && type !== 'geosite' && type !== 'ja4') {
        setRulesModalStatus('type must be geoip, geosite, or ja4.');
        return;
      }
      parsed.type = type;

      const urlRaw = parsed.url;
      if (urlRaw !== undefined && urlRaw !== null && typeof urlRaw !== 'string') {
        setRulesModalStatus('url must be a string.');
        return;
      }
      const url = String(urlRaw || '').trim();
      if (!url) {
        setRulesModalStatus('url is required.');
        return;
      }
      parsed.url = url;

      const enabledRaw = parsed.enabled;
      if (enabledRaw !== undefined && enabledRaw !== null && typeof enabledRaw !== 'boolean') {
        setRulesModalStatus('enabled must be a boolean.');
        return;
      }

      const intervalRaw = parsed.interval;
      if (intervalRaw !== undefined && intervalRaw !== null) {
        if (typeof intervalRaw !== 'string') {
          setRulesModalStatus('interval must be a string.');
          return;
        }
        const interval = intervalRaw.trim();
        if (!interval) {
          delete parsed.interval;
        } else {
          parsed.interval = interval;
        }
      }

      const cronRaw = parsed.cron;
      if (cronRaw !== undefined && cronRaw !== null) {
        if (typeof cronRaw !== 'string') {
          setRulesModalStatus('cron must be a string.');
          return;
        }
        const cron = cronRaw.trim();
        if (!cron) {
          delete parsed.cron;
        } else {
          parsed.cron = cron;
        }
      }

      const crontabRaw = parsed.crontab;
      if (crontabRaw !== undefined && crontabRaw !== null) {
        if (typeof crontabRaw !== 'string') {
          setRulesModalStatus('crontab must be a string.');
          return;
        }
        const crontab = crontabRaw.trim();
        if (!crontab) {
          delete parsed.crontab;
        } else {
          parsed.crontab = crontab;
        }
      }

      const interval = String(parsed.interval || '').trim();
      const cronExpr = String(parsed.cron || parsed.crontab || '').trim();
      if (interval && cronExpr) {
        setRulesModalStatus('interval and cron/crontab cannot both be set.');
        return;
      }
    }

    if (target === 'inbound') {
      const tagRaw = parsed.tag;
      if (tagRaw !== undefined && tagRaw !== null && typeof tagRaw !== 'string') {
        setRulesModalStatus('tag must be a string.');
        return;
      }
      const protocolRaw = parsed.protocol;
      if (protocolRaw !== undefined && protocolRaw !== null && typeof protocolRaw !== 'string') {
        setRulesModalStatus('protocol must be a string.');
        return;
      }
      const listenRaw = parsed.listen;
      if (listenRaw !== undefined && listenRaw !== null && typeof listenRaw !== 'string') {
        setRulesModalStatus('listen must be a string.');
        return;
      }
      const portRaw = parsed.port;
      if (
        portRaw !== undefined
        && portRaw !== null
        && typeof portRaw !== 'number'
        && typeof portRaw !== 'string'
      ) {
        setRulesModalStatus('port must be a number or string.');
        return;
      }
    }

    if (target === 'firewallRule') {
      parsed = normalizeFirewallRule(parsed);
      if (parsed.ruleTag !== undefined && parsed.ruleTag !== null && typeof parsed.ruleTag !== 'string') {
        setRulesModalStatus('ruleTag must be a string.');
        return;
      }
      if (
        parsed.destination !== undefined
        || parsed.outboundTag !== undefined
        || parsed.balancerTag !== undefined
      ) {
        setRulesModalStatus('Firewall rules do not support destination/outboundTag/balancerTag.');
        return;
      }
      if (parsed.reLookup !== undefined) {
        setRulesModalStatus('Firewall rules do not support reLookup.');
        return;
      }
      if (parsed.tcpConcurrent !== undefined) {
        setRulesModalStatus('Firewall rules do not support tcpConcurrent.');
        return;
      }
      const actionRaw = parsed.action;
      if (
        actionRaw !== undefined
        && actionRaw !== null
        && typeof actionRaw !== 'string'
        && typeof actionRaw !== 'number'
      ) {
        setRulesModalStatus('action must be a string or number.');
        return;
      }
      if (typeof actionRaw === 'number') {
        if (!(actionRaw in FIREWALL_ACTION_LABELS)) {
          setRulesModalStatus('action must be mark, allow, block, limit, speed, or trigger.');
          return;
        }
        parsed.action = FIREWALL_ACTION_LABELS[actionRaw];
      }
      if (typeof parsed.action === 'string') {
        parsed.action = parsed.action.trim();
      }
      const triggerValidationError = validateFirewallTrigger(parsed);
      if (triggerValidationError) {
        setRulesModalStatus(triggerValidationError);
        return;
      }
      const limitRaw = parsed.limit;
      if (
        limitRaw !== undefined
        && limitRaw !== null
        && (typeof limitRaw !== 'object' || Array.isArray(limitRaw))
      ) {
        setRulesModalStatus('limit must be a JSON object.');
        return;
      }
      if (!String(parsed.ruleTag || '').trim() && !String(parsed.action || '').trim()) {
        setRulesModalStatus('Firewall rule without ruleTag must set action.');
        return;
      }
    }

    const nextItems = target === 'rule'
      ? (Array.isArray(configRules) ? [...configRules] : [])
      : target === 'balancer'
        ? (Array.isArray(configBalancers) ? [...configBalancers] : [])
        : target === 'firewallRule'
          ? [...getFirewallRuleList(configFirewall)]
        : target === 'inbound'
          ? (Array.isArray(configInbounds) ? [...configInbounds] : [])
          : target === 'subscription'
            ? (Array.isArray(configSubscriptionOutbounds) ? [...configSubscriptionOutbounds] : [])
            : target === 'subscriptionDatabase'
              ? (Array.isArray(configSubscriptionDatabases) ? [...configSubscriptionDatabases] : [])
              : (Array.isArray(configOutbounds) ? [...configOutbounds] : []);
    if (rulesModalMode === 'edit') {
      if (rulesModalIndex < 0 || rulesModalIndex >= nextItems.length) {
        setRulesModalStatus(`${target} index out of range.`);
        return;
      }
      const sourceIndex = rulesModalIndex;
      const [currentItem] = nextItems.splice(sourceIndex, 1);
      const afterIndex = Number(rulesModalInsertAfter);
      let insertIndex = 0;
      if (Number.isFinite(afterIndex) && afterIndex >= 0) {
        const adjustedAfter = afterIndex < sourceIndex ? afterIndex + 1 : afterIndex;
        insertIndex = Math.min(Math.max(adjustedAfter, 0), nextItems.length);
      }
      nextItems.splice(insertIndex, 0, parsed ?? currentItem);
    } else {
      const afterIndex = Number(rulesModalInsertAfter);
      const insertIndex = Number.isFinite(afterIndex) && afterIndex >= 0
        ? Math.min(afterIndex + 1, nextItems.length)
        : 0;
      nextItems.splice(insertIndex, 0, parsed);
    }

    setRulesModalSaving(true);
    if (target === 'rule' || target === 'balancer' || target === 'firewallRule') {
      if (target === 'rule') {
        setConfigRules(nextItems);
        stageRoutingDraft(nextItems, configBalancers);
      } else if (target === 'balancer') {
        setConfigBalancers(nextItems);
        stageRoutingDraft(configRules, nextItems);
      } else {
        const nextFirewall = normalizeFirewallConfig({
          ...(configFirewall && typeof configFirewall === 'object' ? configFirewall : {}),
          rules: nextItems
        });
        setConfigFirewall(nextFirewall);
        stageFirewallDraft(nextFirewall);
      }
      setRulesModalStatus('Saved locally.');
      announce(target, `${target === 'firewallRule' ? 'Firewall rule' : target === 'rule' ? 'Rule' : 'Balancer'} saved locally. Hot reload core to apply.`);
      closeRulesModal({ force: true });
      setRulesModalSaving(false);
      return;
    }
    setRulesModalStatus('Saving...');
    announce(target, 'Saving config entry...', 'progress');
    try {
      if (target === 'subscription' || target === 'subscriptionDatabase') {
        const nextOutbounds = target === 'subscription'
          ? nextItems
          : (Array.isArray(configSubscriptionOutbounds) ? [...configSubscriptionOutbounds] : []);
        const nextDatabases = target === 'subscriptionDatabase'
          ? nextItems
          : (Array.isArray(configSubscriptionDatabases) ? [...configSubscriptionDatabases] : []);
        const subscription = buildSubscriptionPatch({
          inbound: configSubscriptionInbound,
          outbounds: nextOutbounds,
          databases: nextDatabases,
          full: configSubscriptionFull
        });
        await writeSubscriptionConfig(subscription);
        setConfigSubscriptionOutbounds(nextOutbounds);
        setConfigSubscriptionDatabases(nextDatabases);
        if (!subscription) {
          setConfigSubscriptionInbound('');
          setConfigSubscriptionFull([]);
        }
      } else {
        const endpoint = target === 'outbound'
          ? 'outbounds'
          : target === 'inbound'
            ? 'inbounds'
            : target === 'firewallRule'
              ? 'firewall'
            : 'routing';
        const body =
          target === 'rule'
            ? { rules: nextItems }
          : target === 'balancer'
              ? { balancers: nextItems }
            : target === 'firewallRule'
              ? {
                firewall: normalizeFirewallConfig({
                  ...(configFirewall && typeof configFirewall === 'object' ? configFirewall : {}),
                  rules: nextItems
                })
              }
            : target === 'inbound'
                ? { inbounds: nextItems }
                : { outbounds: nextItems };
        const path = target === 'outbound'
          ? configOutboundsPath
          : target === 'inbound'
            ? configInboundsPath
            : target === 'firewallRule'
              ? configFirewallPath
            : configRulesPath;
        await fetchJson(`${apiBase}/config/${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(target === 'outbound' || target === 'inbound' || target === 'firewallRule'
              ? body
              : { routing: body }),
            path: path || undefined
          })
        });
        if (target === 'rule') {
          setConfigRules(nextItems);
        } else if (target === 'balancer') {
          setConfigBalancers(nextItems);
        } else if (target === 'firewallRule') {
          setConfigFirewall(normalizeFirewallConfig({
            ...(configFirewall && typeof configFirewall === 'object' ? configFirewall : {}),
            rules: nextItems
          }));
        } else if (target === 'inbound') {
          setConfigInbounds(nextItems);
        } else {
          setConfigOutbounds(nextItems);
        }
        if (target === 'rule' || target === 'balancer') {
          fetchRules(apiBase).catch(() => {});
        }
      }
      markHotReloadPending?.('all', apiBase);
      setConfigStatus(target, 'Saved to config. Hot reload core to apply.');
      setRulesModalStatus('Saved');
      announce(target, 'Saved to config. Hot reload core to apply.');
      closeRulesModal({ force: true });
    } catch (err) {
      setRulesModalStatus(`Save failed: ${err.message}`);
      announce(target, `Save failed: ${err.message}`, 'error');
    } finally {
      setRulesModalSaving(false);
    }
  };

  return {
    getRuleLabel,
    getBalancerLabel,
    getOutboundLabel,
    getInboundLabel,
    getSubscriptionLabel,
    getSubscriptionDatabaseLabel,
    getFirewallRuleLabel,
    openRulesModal,
    openDeleteConfirm,
    reorderRoutingRules,
    reorderFirewallRules,
    toggleFirewallRuleEnabled,
    closeDeleteConfirm,
    confirmDelete,
    closeRulesModal,
    formatRulesModalJson,
    saveRulesModal
  };
}
