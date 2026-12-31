import { useEffect, useMemo, useState } from 'react';
import { getEditorModePreference, isFailedStatusText, setEditorModePreference } from '../../dashboardShared';
import { CONFIG_JSON5_HINT } from '../common/configJson.js';
import { Dialog } from '../common/Dialog';
import { Json5Editor, ViewToggle } from '../common/editorParts';
import { EntityActions, EntityCard } from '../common/EntityCard';
import { EmptyState, SectionList, StatusText } from '../common/panelPrimitives';
import { useSortableRuleList } from '../common/useSortableRuleList';
import { TrashIcon } from '../connections/actionIcons';
import {
  addDnsHost,
  dnsListToText,
  dnsServerSummary,
  dnsTextToList,
  dnsTcpRaceCacheEnabled,
  formatDnsEditorConfig,
  normalizeDnsHostTargets,
  normalizeDnsServer,
  parseDnsEditorText,
  reorderDnsServers,
  removeDnsHost,
  removeDnsServer,
  setDnsObjectField,
  setDnsTcpRaceCache,
  upsertDnsHost,
  upsertDnsServer,
  validateDnsEditorConfig
} from './dnsEditor';

const QUERY_STRATEGIES = [
  ['', 'Default (UseIP)'],
  ['UseIP', 'Use IP'],
  ['UseIPv4', 'IPv4 only'],
  ['UseIPv6', 'IPv6 only'],
  ['UseSystem', 'System resolver']
];

const OPTIONAL_BOOLEAN_OPTIONS = [
  ['', 'Inherit'],
  ['true', 'Enabled'],
  ['false', 'Disabled']
];

function BufferedField({ value, onCommit, ...props }) {
  const normalized = value === undefined || value === null ? '' : String(value);
  const [draft, setDraft] = useState(normalized);

  useEffect(() => {
    setDraft(normalized);
  }, [normalized]);

  const commit = () => {
    if (draft !== normalized) onCommit(draft);
  };

  return (
    <input
      {...props}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function DnsHostTargetsEditor({ value, disabled = false, onChange }) {
  const targets = normalizeDnsHostTargets(value);
  const [draft, setDraft] = useState('');

  const updateTarget = (index, nextValue) => {
    const nextTargets = [...targets];
    nextTargets[index] = String(nextValue ?? '').trim();
    onChange(nextTargets);
  };

  const removeTarget = (index) => {
    if (targets.length <= 1) return;
    onChange(targets.filter((_, targetIndex) => targetIndex !== index));
  };

  const addTarget = () => {
    const target = draft.trim();
    if (!target) return;
    onChange([...targets, target]);
    setDraft('');
  };

  return (
    <div className="dns-host-targets-editor">
      <span className="dns-host-targets-label">Target IP/domain blocks</span>
      <div className="dns-host-target-blocks">
        {targets.map((target, index) => (
          <div className="dns-host-target-block" key={`${index}:${target}`}>
            <span className="dns-host-target-index">{`Target ${index + 1}`}</span>
            <BufferedField
              value={target}
              disabled={disabled}
              aria-label={`DNS host target ${index + 1}`}
              placeholder="127.0.0.1 or target.example"
              onCommit={(nextValue) => updateTarget(index, nextValue)}
            />
            <button
              className="action-icon-button action-icon-danger"
              type="button"
              title="Delete target block"
              aria-label={`Delete DNS host target ${index + 1}`}
              disabled={disabled || targets.length <= 1}
              onClick={() => removeTarget(index)}
            >
              <TrashIcon />
            </button>
          </div>
        ))}
      </div>
      <div className="dns-host-target-add">
        <input
          value={draft}
          disabled={disabled}
          aria-label="New DNS host target"
          placeholder="Add another IP or domain"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addTarget();
            }
          }}
        />
        <button className="ghost" type="button" disabled={disabled || !draft.trim()} onClick={addTarget}>
          Add target
        </button>
      </div>
    </div>
  );
}

function ToggleField({ label, checked, onChange, hint = '' }) {
  return (
    <label className="dns-toggle-field">
      <input type="checkbox" checked={checked === true} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <strong>{label}</strong>
        {hint ? <small>{hint}</small> : null}
      </span>
    </label>
  );
}

function OptionalBooleanField({ label, value, onChange }) {
  const selected = value === true ? 'true' : value === false ? 'false' : '';
  return (
    <label className="form-field">
      <span>{label}</span>
      <select
        value={selected}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next === '' ? undefined : next === 'true');
        }}
      >
        {OPTIONAL_BOOLEAN_OPTIONS.map(([option, title]) => (
          <option value={option} key={option || 'inherit'}>{title}</option>
        ))}
      </select>
    </label>
  );
}

function QueryStrategyField({ value, onChange }) {
  const normalized = String(value || '');
  const matched = QUERY_STRATEGIES.find(([option]) => option.toLowerCase() === normalized.toLowerCase());
  return (
    <label className="form-field">
      <span>Query strategy</span>
      <select value={matched?.[0] || ''} onChange={(event) => onChange(event.target.value)}>
        {QUERY_STRATEGIES.map(([option, title]) => (
          <option value={option} key={option || 'default'}>{title}</option>
        ))}
      </select>
      {!matched && normalized ? <small>Current custom value: {normalized}</small> : null}
    </label>
  );
}

function DnsServerDetails({ summary }) {
  const details = [
    ['Domain rules', summary.domains],
    ['Expected IPs', summary.expectedIPs],
    ['Unexpected IPs', summary.unexpectedIPs],
    ['Outbound tags', summary.outboundTags],
    [summary.inheritsEcs ? 'Global ECS' : 'ECS', summary.ecs ? [summary.ecs] : []]
  ].filter(([, values]) => values.length > 0);

  if (details.length === 0) return null;
  return (
    <dl className="dns-server-details">
      {details.map(([label, values]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {values.map((value, index) => <code className="mono" key={`${index}:${value}`}>{value}</code>)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function DnsEditorCard({
  editor,
  uiLanguage,
  hotReloadBusy,
  openInfoModal
}) {
  const { ready, text, dirty, saving, path, changeText, setStatus } = editor;
  const status = editor.status || editor.error;
  const zh = uiLanguage === 'zh';
  const [section, setSection] = useState(() => getEditorModePreference('dns', 'servers', ['servers', 'hosts', 'global', 'advanced']));
  const [modal, setModal] = useState(null);
  const [modalStatus, setModalStatus] = useState('');
  const parsed = useMemo(() => parseDnsEditorText(text), [text]);
  const config = parsed.config;
  const validationError = parsed.error || validateDnsEditorConfig(config);
  const servers = Array.isArray(config?.servers) ? config.servers : [];
  const summaries = servers.map((server, index) => dnsServerSummary(server, index, config?.clientIp));
  const hosts = config?.hosts && typeof config.hosts === 'object' && !Array.isArray(config.hosts)
    ? config.hosts
    : {};

  const reload = () => editor.load({ force: true });

  const selectSection = (nextSection) => {
    setEditorModePreference('dns', nextSection);
    setSection(nextSection);
  };

  useEffect(() => {
    if (ready && parsed.error && section !== 'advanced') {
      setEditorModePreference('dns', 'advanced');
      setSection('advanced');
    }
  }, [ready, parsed.error, section]);

  const commitConfig = (nextConfig, message = '') => {
    changeText(formatDnsEditorConfig(nextConfig), message);
  };

  const mutateConfig = (updater, message = '') => {
    if (!config) {
      setStatus(parsed.error || 'Fix the advanced JSON before using visual controls.');
      return;
    }
    const next = updater(config);
    if (next !== config) commitConfig(next, message);
  };

  const reorderServerRules = (fromIndex, targetIndex, position) => {
    mutateConfig((current) => reorderDnsServers(current, fromIndex, targetIndex, position));
  };

  const sortable = useSortableRuleList({ onReorder: reorderServerRules });

  const setRootField = (key, value, options) => {
    mutateConfig((current) => setDnsObjectField(current, key, value, options));
  };

  const setRootNumber = (key, raw) => {
    const value = String(raw || '').trim();
    if (!value) {
      setRootField(key, undefined);
      return;
    }
    if (!/^\d+$/.test(value)) {
      setStatus(`${key} must be a non-negative integer.`);
      return;
    }
    setRootField(key, Number(value));
  };

  const closeModal = () => {
    setModal(null);
    setModalStatus('');
  };

  const openServerModal = (index = null) => {
    if (!config) {
      setStatus(parsed.error || 'Fix the advanced JSON before opening the visual editor.');
      return;
    }
    const isNew = index === null;
    setModal({
      type: 'server',
      index,
      draft: isNew ? { address: '1.1.1.1' } : normalizeDnsServer(servers[index])
    });
    setModalStatus('');
  };

  const openHostModal = (name = null) => {
    if (!config) {
      setStatus(parsed.error || 'Fix the advanced JSON before opening the visual editor.');
      return;
    }
    const isNew = name === null;
    const configWithDefault = isNew ? addDnsHost(config) : config;
    const defaultName = isNew
      ? Object.keys(configWithDefault.hosts || {}).find((candidate) => !Object.prototype.hasOwnProperty.call(hosts, candidate)) || 'example.local'
      : name;
    setModal({
      type: 'host',
      previousName: name,
      name: defaultName,
      targets: isNew ? ['127.0.0.1'] : normalizeDnsHostTargets(hosts[name])
    });
    setModalStatus('');
  };

  const updateModalServer = (key, value, options) => {
    setModal((current) => current?.type === 'server'
      ? { ...current, draft: setDnsObjectField(current.draft, key, value, options) }
      : current);
  };

  const updateModalServerNumber = (key, raw) => {
    const value = String(raw || '').trim();
    if (!value) {
      updateModalServer(key, undefined);
      return;
    }
    if (!/^\d+$/.test(value)) {
      setModalStatus(`${key} must be a non-negative integer.`);
      return;
    }
    updateModalServer(key, Number(value));
  };

  const saveServerModal = () => {
    if (!modal || modal.type !== 'server') return;
    if (!config) {
      setModalStatus(parsed.error || 'Fix the advanced JSON before saving.');
      return;
    }
    const result = upsertDnsServer(config, modal.index, modal.draft);
    if (result.error) {
      setModalStatus(result.error);
      return;
    }
    commitConfig(result.config);
    closeModal();
  };

  const saveHostModal = () => {
    if (!modal || modal.type !== 'host') return;
    if (!config) {
      setModalStatus(parsed.error || 'Fix the advanced JSON before saving.');
      return;
    }
    const result = upsertDnsHost(config, modal.previousName, modal.name, modal.targets);
    if (result.error) {
      setModalStatus(result.error);
      return;
    }
    commitConfig(result.config);
    closeModal();
  };

  const renderGlobalSettings = () => (
    <div className="dns-editor-section-body">
      <div className="dns-editor-section-title">
        <div>
          <h4>Global resolver settings</h4>
          <p>Defaults inherited by every DNS server unless overridden by a server rule.</p>
        </div>
      </div>
      <div className="dns-editor-form-grid">
        <label className="form-field">
          <span>DNS tag</span>
          <BufferedField
            value={config?.tag}
            placeholder="dns"
            onCommit={(value) => setRootField('tag', value, { deleteEmpty: true })}
          />
        </label>
        <label className="form-field">
          <span>Client IP / ECS</span>
          <BufferedField
            value={config?.clientIp}
            placeholder="10.0.0.1"
            onCommit={(value) => setRootField('clientIp', value, { deleteEmpty: true })}
          />
        </label>
        <QueryStrategyField
          value={config?.queryStrategy}
          onChange={(value) => setRootField('queryStrategy', value, { deleteEmpty: true })}
        />
        <label className="form-field">
          <span>Cache size</span>
          <BufferedField
            type="number"
            min="0"
            value={config?.cacheSize}
            placeholder="0"
            onCommit={(value) => setRootNumber('cacheSize', value)}
          />
        </label>
        <label className="form-field">
          <span>{zh ? '过期记录复用时长（秒，0 表示不限）' : 'Stale window (seconds, 0 for unlimited)'}</span>
          <BufferedField
            type="number"
            min="0"
            value={config?.serveExpiredTTL}
            placeholder="0"
            onCommit={(value) => setRootNumber('serveExpiredTTL', value)}
          />
        </label>
        <OptionalBooleanField
          label={zh ? '过期应答（旧版 serveStale）' : 'Serve stale (legacy)'}
          value={config?.serveStale}
          onChange={(value) => setRootField('serveStale', value)}
        />
        <OptionalBooleanField
          label={zh ? '乐观缓存（优先于 serveStale）' : 'Optimistic cache (overrides serveStale)'}
          value={config?.optimisticCache}
          onChange={(value) => setRootField('optimisticCache', value)}
        />
      </div>
      <div className="dns-toggle-grid">
        <ToggleField label="Disable cache" checked={config?.disableCache} onChange={(value) => setRootField('disableCache', value)} />
        <ToggleField label="Disable fallback" hint="Skip the fallback list. If no server qualifies, the core uses the first eligible server." checked={config?.disableFallback} onChange={(value) => setRootField('disableFallback', value)} />
        <ToggleField label="Disable fallback if matched" hint="Skip the fallback list when at least one domain rule matches." checked={config?.disableFallbackIfMatch} onChange={(value) => setRootField('disableFallbackIfMatch', value)} />
        <ToggleField label="Parallel query" checked={config?.enableParallelQuery} onChange={(value) => setRootField('enableParallelQuery', value)} />
        <ToggleField label="Use system hosts" checked={config?.useSystemHosts} onChange={(value) => setRootField('useSystemHosts', value)} />
        <ToggleField
          label={zh ? 'TCP 竞速缓存' : 'TCP race cache'}
          hint={zh
            ? '默认开启。仅在 DNS 记录有效期内复用胜出 IP。过期后暂停复用，刷新后同族地址集合不变时可继续沿用。关闭缓存仍可竞速。'
            : 'On by default. Reuse pauses at DNS expiry and can resume when a refresh confirms the same addresses in that family. Turning this off keeps TCP racing available.'}
          checked={dnsTcpRaceCacheEnabled(config)}
          onChange={(value) => mutateConfig((current) => setDnsTcpRaceCache(current, value))}
        />
      </div>
    </div>
  );

  const renderServers = () => (
    <div className="dns-editor-section-body">
      {servers.length === 0 ? (
        <EmptyState message="The core uses the system resolver when no upstreams are configured." />
      ) : (
        <div className="entity-list">
          {servers.map((rawServer, index) => {
            const server = normalizeDnsServer(rawServer);
            const summary = summaries[index];
            const canFallback = config?.disableFallback !== true && server.skipFallback !== true;
            const selection = summary.domains.length
              ? (canFallback ? 'Match + fallback' : 'Match only')
              : (canFallback ? 'Fallback only' : 'No domain rule or fallback');
            return (
              <EntityCard
                {...sortable.getRowProps(index)}
                key={`dns-server-${index}`}
                index={index + 1}
                handle={sortable.getHandleProps(index, 'DNS server rule', { disabled: saving })}
                title={summary.title}
                tags={[selection, server.finalQuery === true && 'Final query']}
                actions={(
                  <EntityActions
                    label={`DNS server rule ${index + 1}`}
                    disabled={saving}
                    onInfo={() => openInfoModal(`DNS server · ${summary.title}`, rawServer)}
                    onDelete={() => mutateConfig((current) => removeDnsServer(current, index))}
                    onEdit={() => openServerModal(index)}
                  />
                )}
              >
                <p className="mono">{summary.endpoint}</p>
                <DnsServerDetails summary={summary} />
              </EntityCard>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderHosts = () => {
    const entries = Object.entries(hosts);
    return (
      <div className="dns-editor-section-body">
        <div className="dns-editor-section-title">
          <div>
            <h4>Static host rules</h4>
            <p>Map exact, domain, full, regexp, keyword, geosite or ext patterns to IPs or another domain.</p>
          </div>
          <button className="primary" type="button" onClick={() => openHostModal()} disabled={saving || !config}>Add host</button>
        </div>
        {entries.length === 0 ? (
          <EmptyState message="No DNS host mappings configured." />
        ) : (
          <div className="entity-list">
            {entries.map(([name, value], index) => (
              <EntityCard
                key={name}
                index={index + 1}
                title={name}
                actions={(
                  <EntityActions
                    label={`DNS host rule ${name}`}
                    disabled={saving}
                    onInfo={() => openInfoModal(`DNS host · ${name}`, { [name]: value })}
                    onDelete={() => mutateConfig((current) => removeDnsHost(current, name))}
                    onEdit={() => openHostModal(name)}
                  />
                )}
              >
                <p className="mono">{normalizeDnsHostTargets(value).join(', ')}</p>
              </EntityCard>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderEditorModal = () => {
    if (!modal) return null;
    const isServer = modal.type === 'server';
    const draft = isServer ? modal.draft : null;
    const setServerList = (key, legacyKey, rawValue) => {
      const values = dnsTextToList(rawValue);
      setModal((current) => {
        if (current?.type !== 'server') return current;
        const next = setDnsObjectField(current.draft, key, values.length ? values : undefined);
        if (legacyKey) delete next[legacyKey];
        return { ...current, draft: next };
      });
    };
    const modalTitle = isServer
      ? (modal.index === null ? 'Add DNS server' : `Edit DNS server #${modal.index + 1}`)
      : (modal.previousName === null ? 'Add host mapping' : `Edit host mapping: ${modal.previousName}`);
    return (
      <Dialog
        title={modalTitle}
        description="Changes stay in this draft until you save."
        dismissible
        closeDisabled={saving}
        onClose={closeModal}
        status={modalStatus}
        actions={(
          <>
            <button className="ghost" type="button" onClick={closeModal} disabled={saving}>Cancel</button>
            <button className="primary" type="button" onClick={isServer ? saveServerModal : saveHostModal} disabled={saving}>Save</button>
          </>
        )}
      >
        {isServer ? (
          <div className="dns-editor-form-grid">
            <label className="form-field dns-field-wide">
              <span>Address</span>
              <input autoFocus value={draft.address ?? ''} placeholder="1.1.1.1 or https://dns.example/dns-query" onChange={(event) => updateModalServer('address', event.target.value, { deleteEmpty: true })} />
            </label>
            <label className="form-field"><span>Port</span><input type="number" min="0" max="65535" value={draft.port ?? ''} placeholder="53" onChange={(event) => updateModalServerNumber('port', event.target.value)} /></label>
            <label className="form-field"><span>Rule tag</span><input value={draft.tag ?? ''} placeholder="cloudflare" onChange={(event) => updateModalServer('tag', event.target.value, { deleteEmpty: true })} /></label>
            <label className="form-field"><span>Client IP / ECS</span><input value={draft.clientIp ?? ''} placeholder={config?.clientIp || '10.0.0.1'} onChange={(event) => updateModalServer('clientIp', event.target.value, { deleteEmpty: true })} /><small>Applies to ECS-capable queries whenever this server is selected.</small></label>
            <QueryStrategyField value={draft.queryStrategy} onChange={(value) => updateModalServer('queryStrategy', value, { deleteEmpty: true })} />
            <label className="form-field"><span>Timeout (ms)</span><input type="number" min="0" value={draft.timeoutMs ?? ''} placeholder="2000" onChange={(event) => updateModalServerNumber('timeoutMs', event.target.value)} /></label>
            <label className="form-field"><span>Serve expired TTL</span><input type="number" min="0" value={draft.serveExpiredTTL ?? ''} placeholder={String(config?.serveExpiredTTL ?? 0)} onChange={(event) => updateModalServerNumber('serveExpiredTTL', event.target.value)} /></label>
            <OptionalBooleanField label="Disable cache" value={draft.disableCache} onChange={(value) => updateModalServer('disableCache', value)} />
            <OptionalBooleanField label="Serve stale" value={draft.serveStale} onChange={(value) => updateModalServer('serveStale', value)} />
            <OptionalBooleanField label="Optimistic cache" value={draft.optimisticCache} onChange={(value) => updateModalServer('optimisticCache', value)} />
            <label className="form-field dns-field-list"><span>Domain rules</span><textarea rows="4" value={dnsListToText([...dnsTextToList(draft.domains), ...dnsTextToList(draft.domain)])} placeholder={'domain:example.com\nfull:www.example.com\ngeosite:cn'} onChange={(event) => setServerList('domains', 'domain', event.target.value)} /></label>
            <label className="form-field dns-field-list"><span>Expected IP rules</span><textarea rows="4" value={dnsListToText(dnsServerSummary(draft).expectedIPs)} placeholder={'geoip:cn\n10.0.0.0/8\n*'} onChange={(event) => setServerList('expectedIPs', 'expectIPs', event.target.value)} /></label>
            <label className="form-field dns-field-list"><span>Unexpected IP rules</span><textarea rows="4" value={dnsListToText(draft.unexpectedIPs)} placeholder={'geoip:private\n*'} onChange={(event) => setServerList('unexpectedIPs', null, event.target.value)} /></label>
            <label className="form-field dns-field-list"><span>Outbound tags</span><textarea rows="4" value={dnsListToText(dnsServerSummary(draft).outboundTags)} placeholder={'direct\nproxy'} onChange={(event) => setServerList('outboundTags', 'outboundTag', event.target.value)} /></label>
            <div className="dns-toggle-grid dns-modal-toggle-grid">
              <ToggleField label="Skip fallback" hint="Keep this server out of the fallback list. Matching domain rules can still select it." checked={draft.skipFallback} onChange={(value) => updateModalServer('skipFallback', value)} />
              <ToggleField label="Final query" hint="Stop adding candidates after this server." checked={draft.finalQuery} onChange={(value) => updateModalServer('finalQuery', value)} />
            </div>
          </div>
        ) : (
          <div className="dns-host-modal-form">
            <label className="form-field">
              <span>Domain rule</span>
              <input autoFocus value={modal.name} placeholder="domain:example.com" onChange={(event) => setModal((current) => current?.type === 'host' ? { ...current, name: event.target.value } : current)} />
            </label>
            <DnsHostTargetsEditor value={modal.targets} disabled={saving} onChange={(targets) => setModal((current) => current?.type === 'host' ? { ...current, targets } : current)} />
          </div>
        )}
      </Dialog>
    );
  };

  const renderAdvanced = () => (
    <div className="dns-editor-section-body">
      <div className="dns-editor-section-title">
        <div>
          <h4>Advanced JSON5</h4>
          <p>Unknown and newly introduced DNS fields remain available here.</p>
          <p>{CONFIG_JSON5_HINT}</p>
        </div>
        <button className="ghost" type="button" onClick={editor.format} disabled={saving}>Format JSON5</button>
      </div>
      <Json5Editor
        value={text}
        onChange={(value) => changeText(value)}
        disabled={saving}
        label="Edit DNS config JSON5"
      />
    </div>
  );

  return (
    <div className="group-card dns-visual-editor">
      <div className="group-header">
        <div>
          <h3>DNS list</h3>
          {path ? <p className="group-meta mono">Config: {path}</p> : null}
        </div>
        <div className="group-actions">
          {dirty ? <span className="meta-pill">Unsaved changes</span> : null}
          <button className="ghost" type="button" onClick={reload} disabled={saving || hotReloadBusy}>Reload config</button>
          <button className="ghost" type="button" onClick={editor.reset} disabled={!ready || !dirty || saving}>Reset</button>
          <button className="primary" type="button" onClick={editor.save} disabled={!ready || !dirty || saving || hotReloadBusy || Boolean(validationError)}>
            {saving ? 'Saving...' : 'Save DNS'}
          </button>
        </div>
      </div>
      <SectionList
        section={editor}
        onRetry={reload}
      >
        <StatusText text={status} danger={isFailedStatusText(status)} />
        <div className="dns-editor-section-title">
          <ViewToggle
            label="DNS editor sections"
            value={section}
            onChange={selectSection}
            options={[
              { value: 'servers', label: `Server rules (${servers.length})` },
              { value: 'hosts', label: `Hosts (${Object.keys(hosts).length})` },
              { value: 'global', label: 'Global settings' },
              { value: 'advanced', label: 'Advanced JSON5' }
            ]}
          />
          {section === 'servers' ? (
            <button className="primary" type="button" onClick={() => openServerModal()} disabled={saving || !config}>Add server</button>
          ) : null}
        </div>
        {!parsed.error && validationError ? (
          <div className="dns-editor-error">
            <strong>DNS configuration needs attention</strong>
            <span>{validationError}</span>
            <button className="ghost" type="button" onClick={() => selectSection('servers')}>Review rules</button>
          </div>
        ) : null}
        {parsed.error && section !== 'advanced' ? (
          <div className="dns-editor-error">
            <strong>Visual editor paused</strong>
            <span>{parsed.error}</span>
            <button className="ghost" type="button" onClick={() => selectSection('advanced')}>Open Advanced JSON5</button>
          </div>
        ) : section === 'global' ? renderGlobalSettings()
          : section === 'hosts' ? renderHosts()
            : section === 'advanced' ? renderAdvanced()
              : renderServers()}
        {renderEditorModal()}
      </SectionList>
    </div>
  );
}
