import { useCallback, useEffect, useMemo, useState } from 'react';
import { getEditorModePreference, isPlainObject, setEditorModePreference } from '../../dashboardShared';
import { parseConfigJson } from '../common/configJson.js';
import { EditorToolbar, Json5Editor } from '../common/editorParts';
import { EmptyState } from '../common/panelPrimitives';
import { Select } from '../common/Select';
import {
  BLACKHOLE_RESPONSE_TYPES,
  COMMON_OUTBOUND_FIELDS,
  MUX_FIELDS,
  OUTBOUND_PROTOCOLS,
  PROXY_FIELDS,
  appendOutboundArrayItem,
  blackholeResponseToArray,
  blackholeResponseToLegacy,
  changeOutboundProtocol,
  coerceOutboundFieldValue,
  formatOutboundFieldValue,
  formatOutboundValue,
  getLegacyEndpointArrayPath,
  getOutboundFieldValue,
  getPathValue,
  getProtocolGroups,
  getStreamFieldGroups,
  isSupportedOutboundProtocol,
  parseOutboundValue,
  removeOutboundArrayItem,
  setPathValue,
  setTCPDialMode,
  tcpDialScope,
  updateOutboundArrayItem,
  updateOutboundField,
  validateBlackholeResponseArray
} from './outboundVisualHelpers';

const toProtocol = (value) => String(value || '').trim().toLowerCase();

const hasValue = (value) => value !== undefined && value !== null;

/** A field that holds an object. What is typed counts once it can be read. */
const ObjectInput = ({ id, value, placeholder, disabled, onCommit }) => {
  const [text, setText] = useState(() => (value === undefined ? '' : JSON.stringify(value, null, 2)));
  const [error, setError] = useState('');
  const change = (next) => {
    setText(next);
    try {
      const parsed = next.trim() ? parseConfigJson(next) : undefined;
      if (parsed !== undefined && !isPlainObject(parsed)) throw new Error('Enter a JSON object.');
      setError('');
      onCommit(parsed);
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <>
      <textarea
        id={id}
        rows={4}
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        spellCheck={false}
        onChange={(event) => change(event.target.value)}
      />
      {error ? <small className="status-danger" role="alert">{error}</small> : null}
    </>
  );
};

const FieldControl = ({ outbound, field, onUpdate, disabled, idPrefix = '' }) => {
  const value = getOutboundFieldValue(outbound, field);
  const type = field.type || 'text';
  const id = `outbound-field-${idPrefix}${field.path.join('-')}`;
  const [revision, setRevision] = useState(0);
  const clear = () => {
    onUpdate(field, undefined);
    setRevision((current) => current + 1);
  };

  let control;
  if (type === 'boolean') {
    control = (
      <label className="form-check" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          disabled={disabled}
          onChange={(event) => onUpdate(field, event.target.checked)}
        />
        <span>{value === true ? 'Enabled' : 'Disabled'}</span>
      </label>
    );
  } else if (type === 'select') {
    const current = formatOutboundFieldValue(value, type);
    const options = Array.isArray(field.options) ? field.options : [];
    const includesCurrent = !current || options.includes(current);
    control = (
      <Select
        id={id}
        value={current}
        disabled={disabled}
        onChange={(next) => onUpdate(field, next)}
        options={[
          { value: '', label: 'Not set' },
          ...[...(includesCurrent ? [] : [current]), ...options.filter(Boolean)]
            .map((option) => ({ value: option, label: option }))
        ]}
      />
    );
  } else if (type === 'list' || type === 'integerList') {
    control = (
      <textarea
        id={id}
        rows={3}
        value={formatOutboundFieldValue(value, type)}
        placeholder={field.placeholder || 'One value per line'}
        disabled={disabled}
        onChange={(event) => onUpdate(field, event.target.value)}
      />
    );
  } else if (type === 'object') {
    control = (
      <ObjectInput
        key={revision}
        id={id}
        value={value}
        placeholder={field.placeholder}
        disabled={disabled}
        onCommit={(next) => onUpdate(field, next)}
      />
    );
  } else {
    control = (
      <input
        id={id}
        type={type === 'integer' ? 'number' : type}
        value={formatOutboundFieldValue(value, type)}
        min={field.min}
        max={field.max}
        placeholder={field.placeholder || ''}
        disabled={disabled}
        autoComplete={type === 'password' ? 'new-password' : field.autocomplete}
        spellCheck={type === 'password' ? false : undefined}
        onChange={(event) => onUpdate(field, event.target.value)}
      />
    );
  }

  return (
    <div className="form-field">
      <div className="form-field-label">
        <label htmlFor={id}>{field.label}</label>
        {hasValue(value) ? (
          <button className="form-field-clear" type="button" onClick={clear} disabled={disabled}>
            Clear
          </button>
        ) : null}
      </div>
      {control}
    </div>
  );
};

const blackholeResponseFields = (type) => {
  const normalized = String(type || '').trim().toLowerCase();
  const fields = [{ path: ['type'], label: 'Response type', type: 'select', options: BLACKHOLE_RESPONSE_TYPES }];
  if (normalized === 'http-301' || normalized === 'http-302') {
    fields.push({ path: ['redirect_url'], label: 'Redirect URL', placeholder: 'https://example.com/' });
  }
  if (normalized === 'icmp' || normalized.startsWith('icmp-') || normalized === 'echo-request') {
    fields.push(
      { path: ['icmp'], label: 'ICMP request', type: 'select', options: ['echo-request'] },
      { path: ['delay'], label: 'Response delay', placeholder: '1ms, 1s, 500us' }
    );
  }
  return fields;
};

const BlackholeResponseEditor = ({ outbound, commit, disabled }) => {
  const response = getPathValue(outbound, ['settings', 'response']);
  const arrayMode = Array.isArray(response);
  const commitResponse = (nextResponse) => commit(setPathValue(outbound, ['settings', 'response'], nextResponse));

  if (!arrayMode) {
    return (
      <fieldset className="form-group">
        <legend>Response</legend>
        <div className="form-grid">
          {blackholeResponseFields(response?.type).map((field) => (
            <FieldControl
              key={field.path.join('.')}
              outbound={response || {}}
              field={field}
              onUpdate={(selectedField, rawValue) => commitResponse(updateOutboundField(response || {}, selectedField, rawValue))}
              disabled={disabled}
              idPrefix="blackhole-single-"
            />
          ))}
        </div>
        <div className="form-actions">
          <button
            className="ghost"
            type="button"
            disabled={disabled}
            onClick={() => commitResponse(blackholeResponseToArray(response))}
          >
            Use protocol response array
          </button>
          <span>Single-object mode remains compatible with existing configurations.</span>
        </div>
      </fieldset>
    );
  }

  const error = validateBlackholeResponseArray(response);

  const updateEntry = (index, field, rawValue) => {
    const next = response.map((entry, currentIndex) => currentIndex === index
      ? updateOutboundField(isPlainObject(entry) ? entry : {}, field, rawValue)
      : entry);
    commitResponse(next);
  };

  return (
    <fieldset className="form-group">
      <legend>Protocol responses</legend>
      <p className="group-meta">Application protocol matches first; tcp, udp, and icmp act as network fallbacks.</p>
      {response.map((entry, index) => (
        <div className="form-row" key={`${entry?.proto || 'response'}-${index}`}>
          <FieldControl
            outbound={entry || {}}
            field={{ path: ['proto'], label: 'Proto', placeholder: 'http, tls, tcp, udp, or icmp' }}
            onUpdate={(field, rawValue) => updateEntry(index, field, rawValue)}
            disabled={disabled}
            idPrefix={`blackhole-${index}-`}
          />
          {blackholeResponseFields(entry?.type).map((field) => (
            <FieldControl
              key={field.path.join('.')}
              outbound={entry || {}}
              field={field}
              onUpdate={(selectedField, rawValue) => updateEntry(index, selectedField, rawValue)}
              disabled={disabled}
              idPrefix={`blackhole-${index}-`}
            />
          ))}
          <button
            className="ghost danger"
            type="button"
            disabled={disabled || response.length === 1}
            onClick={() => commitResponse(response.filter((_, currentIndex) => currentIndex !== index))}
          >
            Remove
          </button>
        </div>
      ))}
      {error ? <div className="status status-danger" role="alert">{error}</div> : null}
      <div className="form-actions">
        <button
          className="ghost"
          type="button"
          disabled={disabled}
          onClick={() => commitResponse([...response, { proto: '', type: 'none' }])}
        >
          Add protocol response
        </button>
        <button
          className="ghost"
          type="button"
          disabled={disabled || response.length !== 1}
          title={response.length !== 1 ? 'Remove responses until one remains before returning to single-object mode.' : ''}
          onClick={() => commitResponse(blackholeResponseToLegacy(response))}
        >
          Use single response
        </button>
      </div>
    </fieldset>
  );
};

const FieldGroup = ({ title, fields, outbound, onUpdate, disabled }) => (
  <fieldset className="form-group">
    <legend>{title}</legend>
    <div className="form-grid">
      {fields.map((field) => (
        <FieldControl
          key={field.path.join('.')}
          outbound={outbound}
          field={field}
          onUpdate={onUpdate}
          disabled={disabled}
        />
      ))}
    </div>
  </fieldset>
);

const SendThroughEditor = ({ outbound, commit, disabled }) => {
  const value = outbound.sendThrough;
  if (!Array.isArray(value)) {
    return (
      <fieldset className="form-group">
        <legend>Source address</legend>
        <div className="form-grid">
          <FieldControl
            outbound={outbound}
            field={{ path: ['sendThrough'], label: 'Send through', placeholder: '0.0.0.0, origin, srcip, or CIDR' }}
            onUpdate={(field, rawValue) => commit(updateOutboundField(outbound, field, rawValue))}
            disabled={disabled}
          />
        </div>
      </fieldset>
    );
  }

  const updateEntry = (index, key, rawValue) => {
    commit(updateOutboundArrayItem(outbound, ['sendThrough'], index, [key], rawValue || undefined));
  };

  return (
    <fieldset className="form-group">
      <legend>Grouped source addresses</legend>
      <p className="group-meta">Each source can expose a derived outbound tag with IPv4 and IPv6 bindings.</p>
      {value.map((entry, index) => (
        <div className="form-row" key={`${entry?.tag || 'source'}-${index}`}>
          <label>
            <span>Tag</span>
            <input
              value={String(entry?.tag || '')}
              disabled={disabled}
              onChange={(event) => updateEntry(index, 'tag', event.target.value)}
            />
          </label>
          <label>
            <span>IPv4 / source</span>
            <input
              value={String(entry?.v4 || '')}
              disabled={disabled}
              onChange={(event) => updateEntry(index, 'v4', event.target.value)}
            />
          </label>
          <label>
            <span>IPv6</span>
            <input
              value={String(entry?.v6 || '')}
              disabled={disabled}
              onChange={(event) => updateEntry(index, 'v6', event.target.value)}
            />
          </label>
          <button
            className="ghost"
            type="button"
            disabled={disabled}
            onClick={() => commit(removeOutboundArrayItem(outbound, ['sendThrough'], index))}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        className="ghost"
        type="button"
        disabled={disabled}
        onClick={() => commit(appendOutboundArrayItem(outbound, ['sendThrough'], { tag: '', v4: '', v6: '' }))}
      >
        Add source
      </button>
    </fieldset>
  );
};

const userFieldsForProtocol = (protocol) => {
  if (protocol === 'vmess') {
    return [
      { key: 'id', label: 'User ID / UUID' },
      { key: 'security', label: 'Security' },
      { key: 'alterId', label: 'Alter ID', type: 'integer' },
      { key: 'level', label: 'Level', type: 'integer' }
    ];
  }
  if (protocol === 'vless') {
    return [
      { key: 'id', label: 'User ID / UUID' },
      { key: 'encryption', label: 'Encryption' },
      { key: 'flow', label: 'Flow' },
      { key: 'level', label: 'Level', type: 'integer' }
    ];
  }
  return [
    { key: 'user', label: 'Username' },
    { key: 'pass', label: 'Password', type: 'password' },
    { key: 'level', label: 'Level', type: 'integer' }
  ];
};

const serverFieldsForProtocol = (protocol) => {
  if (protocol === 'trojan') {
    return [
      { key: 'password', label: 'Password', type: 'password' },
      { key: 'email', label: 'Email' },
      { key: 'level', label: 'Level', type: 'integer' }
    ];
  }
  if (protocol === 'shadowsocks') {
    return [
      { key: 'method', label: 'Method' },
      { key: 'password', label: 'Password', type: 'password' },
      { key: 'email', label: 'Email' },
      { key: 'level', label: 'Level', type: 'integer' },
      { key: 'uot', label: 'UDP over TCP', type: 'boolean' },
      { key: 'uotVersion', label: 'UoT version', type: 'integer' }
    ];
  }
  return [];
};

const ArrayScalarInput = ({ field, value, onChange, disabled }) => {
  if (field.type === 'boolean') {
    return (
      <label className="form-check">
        <input
          type="checkbox"
          checked={value === true}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{field.label}</span>
      </label>
    );
  }
  return (
    <label>
      <span>{field.label}</span>
      <input
        type={field.type === 'password' ? 'password' : field.type === 'integer' ? 'number' : 'text'}
        value={value === undefined || value === null ? '' : String(value)}
        disabled={disabled}
        autoComplete={field.type === 'password' ? 'new-password' : undefined}
        spellCheck={field.type === 'password' ? false : undefined}
        onChange={(event) => onChange(
          field.type === 'integer'
            ? coerceOutboundFieldValue(event.target.value, 'integer')
            : event.target.value || undefined
        )}
      />
    </label>
  );
};

const LegacyEndpointEditor = ({ outbound, protocol, arrayPath, commit, disabled }) => {
  const endpoints = getPathValue(outbound, arrayPath);
  if (!Array.isArray(endpoints)) return null;
  const usesUsers = protocol === 'vmess' || protocol === 'vless' || protocol === 'socks' || protocol === 'http';
  const updateEndpoint = (endpointIndex, path, value) => {
    commit(updateOutboundArrayItem(outbound, arrayPath, endpointIndex, path, value));
  };

  const updateUser = (endpointIndex, userIndex, field, value) => {
    const endpoint = endpoints[endpointIndex] && typeof endpoints[endpointIndex] === 'object'
      ? endpoints[endpointIndex]
      : {};
    const users = Array.isArray(endpoint.users) ? [...endpoint.users] : [];
    const user = users[userIndex] && typeof users[userIndex] === 'object' ? users[userIndex] : {};
    users[userIndex] = setPathValue(user, [field.key], value);
    updateEndpoint(endpointIndex, ['users'], users);
  };

  const addUser = (endpointIndex) => {
    const endpoint = endpoints[endpointIndex] && typeof endpoints[endpointIndex] === 'object'
      ? endpoints[endpointIndex]
      : {};
    const users = Array.isArray(endpoint.users) ? [...endpoint.users] : [];
    users.push(protocol === 'vless'
      ? { id: '', encryption: 'none' }
      : protocol === 'vmess'
        ? { id: '', security: 'auto' }
        : { user: '', pass: '' });
    updateEndpoint(endpointIndex, ['users'], users);
  };

  const removeUser = (endpointIndex, userIndex) => {
    const endpoint = endpoints[endpointIndex] && typeof endpoints[endpointIndex] === 'object'
      ? endpoints[endpointIndex]
      : {};
    const users = Array.isArray(endpoint.users) ? endpoint.users : [];
    updateEndpoint(endpointIndex, ['users'], users.filter((_user, index) => index !== userIndex));
  };

  const newEndpoint = () => {
    const endpoint = { address: '', port: 443 };
    if (usesUsers) endpoint.users = [];
    return endpoint;
  };

  return (
    <fieldset className="form-group">
      <legend>{arrayPath[arrayPath.length - 1] === 'vnext' ? 'Proxy endpoints' : 'Servers'}</legend>
      <p className="group-meta">Legacy list shape detected; every unknown endpoint and user field is preserved.</p>
      {endpoints.map((endpoint, endpointIndex) => {
        const users = Array.isArray(endpoint?.users) ? endpoint.users : [];
        return (
          <div key={endpointIndex}>
            <div className="form-row">
              <ArrayScalarInput
                field={{ key: 'address', label: 'Address' }}
                value={endpoint?.address}
                disabled={disabled}
                onChange={(value) => updateEndpoint(endpointIndex, ['address'], value)}
              />
              <ArrayScalarInput
                field={{ key: 'port', label: 'Port', type: 'integer' }}
                value={endpoint?.port}
                disabled={disabled}
                onChange={(value) => updateEndpoint(endpointIndex, ['port'], value)}
              />
              {serverFieldsForProtocol(protocol).map((field) => (
                <ArrayScalarInput
                  key={field.key}
                  field={field}
                  value={endpoint?.[field.key]}
                  disabled={disabled}
                  onChange={(value) => updateEndpoint(endpointIndex, [field.key], value)}
                />
              ))}
              <button
                className="ghost"
                type="button"
                disabled={disabled}
                onClick={() => commit(removeOutboundArrayItem(outbound, arrayPath, endpointIndex))}
              >
                Remove endpoint
              </button>
            </div>
            {usesUsers ? (
              <div className="form-nested-list">
                {users.map((user, userIndex) => (
                  <div className="form-row" key={`${user?.id || user?.user || 'user'}-${userIndex}`}>
                    {userFieldsForProtocol(protocol).map((field) => (
                      <ArrayScalarInput
                        key={field.key}
                        field={field}
                        value={user?.[field.key]}
                        disabled={disabled}
                        onChange={(value) => updateUser(endpointIndex, userIndex, field, value)}
                      />
                    ))}
                    <button
                      className="ghost"
                      type="button"
                      disabled={disabled}
                      onClick={() => removeUser(endpointIndex, userIndex)}
                    >
                      Remove user
                    </button>
                  </div>
                ))}
                <button className="ghost" type="button" disabled={disabled} onClick={() => addUser(endpointIndex)}>
                  Add user
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
      <button
        className="ghost"
        type="button"
        disabled={disabled}
        onClick={() => commit(appendOutboundArrayItem(outbound, arrayPath, newEndpoint()))}
      >
        Add endpoint
      </button>
    </fieldset>
  );
};

const WireGuardPeersEditor = ({ outbound, commit, disabled }) => {
  const path = ['settings', 'peers'];
  const peers = getPathValue(outbound, path);
  const list = Array.isArray(peers) ? peers : [];
  const fields = [
    { key: 'endpoint', label: 'Endpoint' },
    { key: 'publicKey', label: 'Public key' },
    { key: 'preSharedKey', label: 'Pre-shared key', type: 'password' },
    { key: 'keepAlive', label: 'Keepalive (s)', type: 'integer' }
  ];
  return (
    <fieldset className="form-group">
      <legend>WireGuard peers</legend>
      {list.map((peer, index) => (
        <div className="form-row" key={`${peer?.endpoint || 'peer'}-${index}`}>
          {fields.map((field) => (
            <ArrayScalarInput
              key={field.key}
              field={field}
              value={peer?.[field.key]}
              disabled={disabled}
              onChange={(value) => commit(updateOutboundArrayItem(outbound, path, index, [field.key], value))}
            />
          ))}
          <label>
            <span>Allowed IPs</span>
            <textarea
              rows={2}
              value={formatOutboundFieldValue(peer?.allowedIPs, 'list')}
              disabled={disabled}
              onChange={(event) => commit(updateOutboundArrayItem(
                outbound,
                path,
                index,
                ['allowedIPs'],
                coerceOutboundFieldValue(event.target.value, 'list')
              ))}
            />
          </label>
          <button
            className="ghost"
            type="button"
            disabled={disabled}
            onClick={() => commit(removeOutboundArrayItem(outbound, path, index))}
          >
            Remove peer
          </button>
        </div>
      ))}
      <button
        className="ghost"
        type="button"
        disabled={disabled}
        onClick={() => commit(appendOutboundArrayItem(outbound, path, {
          endpoint: '',
          publicKey: '',
          allowedIPs: ['0.0.0.0/0', '::/0']
        }))}
      >
        Add peer
      </button>
    </fieldset>
  );
};

const HeadersEditor = ({ outbound, commit, disabled }) => {
  const path = ['settings', 'headers'];
  const headers = getPathValue(outbound, path);
  const entries = headers && typeof headers === 'object' && !Array.isArray(headers)
    ? Object.entries(headers)
    : [];
  const updateHeader = (key, nextKey, nextValue) => {
    const next = { ...(headers || {}) };
    delete next[key];
    if (nextKey) {
      Object.defineProperty(next, nextKey, {
        value: nextValue,
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
    commit(setPathValue(outbound, path, next));
  };
  return (
    <fieldset className="form-group">
      <legend>HTTP headers</legend>
      {entries.map(([key, rawValue], index) => {
        const value = typeof rawValue === 'string' ? rawValue : JSON.stringify(rawValue) ?? '';
        return (
          <div className="form-row" key={`header-${index}`}>
            <label>
              <span>Name</span>
              <input
                value={key}
                disabled={disabled}
                onChange={(event) => updateHeader(key, event.target.value, value)}
              />
            </label>
            <label>
              <span>Value</span>
              <input
                value={value}
                disabled={disabled}
                onChange={(event) => updateHeader(key, key, event.target.value)}
              />
            </label>
            <button className="ghost" type="button" disabled={disabled} onClick={() => updateHeader(key, '', '')}>
              Remove
            </button>
          </div>
        );
      })}
      <button
        className="ghost"
        type="button"
        disabled={disabled}
        onClick={() => {
          let suffix = 1;
          let key = 'X-Header';
          while (headers && Object.prototype.hasOwnProperty.call(headers, key)) {
            suffix += 1;
            key = `X-Header-${suffix}`;
          }
          commit(setPathValue(outbound, path, { ...(headers || {}), [key]: '' }));
        }}
      >
        Add header
      </button>
    </fieldset>
  );
};

export function TCPDialFields({ outbound, commit, disabled, uiLanguage }) {
  const scope = tcpDialScope(outbound);
  if (!scope) return null;
  const zh = uiLanguage === 'zh';
  if (scope === 'axpath') return (
    <div className="form-note">
      {zh ? 'AXPath 独立选路，不使用 TCP 竞速设置。' : 'AXPath selects its own paths and skips TCP racing.'}
    </div>
  );
  const mode = outbound.tcpConcurrent;
  const direct = scope === 'direct';
  const delay = outbound.tcpConcurrentTimeout;
  const invalidMode = mode != null && typeof mode !== 'boolean';
  return (
    <fieldset className="form-group" disabled={disabled}>
      <legend>{zh ? 'TCP 拨号' : 'TCP dialing'}</legend>
      <div className="form-grid">
        <label className="form-field">
          {zh ? '并发竞速' : 'Concurrent TCP dialing'}
          <Select
            value={invalidMode ? 'invalid' : mode == null ? '' : String(mode)}
            onChange={(next) => commit(setTCPDialMode(outbound, next))}
            options={[
              ...(invalidMode ? [{ value: 'invalid', label: zh ? '无效设置' : 'Invalid value', disabled: true }] : []),
              { value: '', label: zh ? '默认（开启）' : 'Default (on)' },
              { value: 'true', label: zh ? '开启' : 'On' },
              { value: 'false', label: zh ? '关闭' : 'Off' }
            ]}
          />
        </label>
        <label className="form-field">
          {zh ? '备用地址族启动延迟（毫秒）' : 'Fallback family delay (ms)'}
          <input type="number" min="0" max="2147483647" step="1" placeholder="250"
            value={delay ?? ''} disabled={!direct && mode === false}
            onChange={event => commit(setPathValue(outbound, ['tcpConcurrentTimeout'],
              event.target.value === '' ? undefined : event.target.valueAsNumber))} />
        </label>
      </div>
      <p className="form-note">
        {direct && (zh ? '路由规则可单独覆盖此直连出站的竞速设置。' : 'Routing rules can override this setting for direct TCP connections.')}
        {scope === 'indirect' && (zh ? '使用多路复用或拨号代理时，路由规则不覆盖此设置。' : 'Route overrides do not apply with multiplexing or a dialer proxy.')}
        {scope === 'proxy' && (zh ? '此设置控制到代理节点的 TCP 连接。' : 'This setting controls TCP connections to the proxy server.')}
        {' '}{zh ? '双栈竞速时，若首组全部失败，另一族立即加入。延迟留空或填 0 使用 250 毫秒。'
          : 'In a dual-stack race, the other family starts sooner if all first attempts fail. Blank or 0 uses 250 ms.'}
      </p>
    </fieldset>
  );
}

export function OutboundVisualEditor({ value, onChange, disabled = false, uiLanguage }) {
  const [mode, setMode] = useState(() => getEditorModePreference('outbound', 'advanced'));
  const parsed = useMemo(() => parseOutboundValue(value), [value]);
  const outbound = parsed.outbound;
  const protocol = toProtocol(outbound?.protocol);
  const protocolSupported = isSupportedOutboundProtocol(protocol);
  const protocolOptions = OUTBOUND_PROTOCOLS.includes(protocol)
    ? OUTBOUND_PROTOCOLS
    : protocol
      ? [...OUTBOUND_PROTOCOLS, protocol]
      : OUTBOUND_PROTOCOLS;
  const endpointArrayPath = outbound ? getLegacyEndpointArrayPath(outbound, protocol) : null;
  const protocolGroups = endpointArrayPath ? [] : getProtocolGroups(protocol, outbound);

  useEffect(() => {
    if (parsed.error) {
      setEditorModePreference('outbound', 'advanced');
      setMode('advanced');
    }
  }, [parsed.error]);

  const commit = useCallback((nextOutbound) => {
    if (disabled || typeof onChange !== 'function') return;
    onChange(formatOutboundValue(nextOutbound));
  }, [disabled, onChange]);

  const updateField = useCallback((field, rawValue) => {
    if (outbound) commit(updateOutboundField(outbound, field, rawValue));
  }, [commit, outbound]);

  const renderVisual = () => {
    if (!outbound) {
      return (
        <EmptyState message="Fix the JSON error in Advanced mode first." />
      );
    }
    return (
      <div className="form-stack">
        <fieldset className="form-group">
          <legend>Identity</legend>
          <div className="form-grid">
            <FieldControl
              outbound={outbound}
              field={COMMON_OUTBOUND_FIELDS[0]}
              onUpdate={updateField}
              disabled={disabled}
            />
            <div className="form-field">
              <div className="form-field-label"><label htmlFor="outbound-protocol">Protocol</label></div>
              <Select
                id="outbound-protocol"
                value={protocol}
                disabled={disabled}
                onChange={(next) => commit(changeOutboundProtocol(outbound, next))}
                options={[
                  { value: '', label: 'Select protocol' },
                  ...protocolOptions.map((option) => ({ value: option, label: option }))
                ]}
              />
            </div>
            {protocolSupported ? COMMON_OUTBOUND_FIELDS.slice(1).map((field) => (
              <FieldControl
                key={field.path.join('.')}
                outbound={outbound}
                field={field}
                onUpdate={updateField}
                disabled={disabled}
              />
            )) : null}
          </div>
        </fieldset>

        {!protocolSupported ? (
          <EmptyState
            message={`${protocol ? `${protocol} has no form here.` : 'Select a protocol.'} Existing settings stay unchanged and can be edited in Advanced JSON5.`}
          />
        ) : (
          <>
        <SendThroughEditor outbound={outbound} commit={commit} disabled={disabled} />

        {protocol === 'blackhole' || protocol === 'block' ? (
          <BlackholeResponseEditor outbound={outbound} commit={commit} disabled={disabled} />
        ) : endpointArrayPath ? (
          <LegacyEndpointEditor
            outbound={outbound}
            protocol={protocol}
            arrayPath={endpointArrayPath}
            commit={commit}
            disabled={disabled}
          />
        ) : protocolGroups.length > 0 ? (
          protocolGroups.map((group) => (
            <FieldGroup
              key={group.title}
              title={group.title}
              fields={group.fields}
              outbound={outbound}
              onUpdate={updateField}
              disabled={disabled}
            />
          ))
        ) : (
          <EmptyState message={`${protocol} has no fields of its own here. Use Advanced JSON5 for them.`} />
        )}

        {protocol === 'http' && !endpointArrayPath ? (
          <HeadersEditor outbound={outbound} commit={commit} disabled={disabled} />
        ) : null}
        {protocol === 'wireguard' ? (
          <WireGuardPeersEditor outbound={outbound} commit={commit} disabled={disabled} />
        ) : null}

        {protocol === 'ntp' ? (
          <div className="form-note">
            The time source is authenticated with NTS. Only one outbound may set the system clock; the others can still serve time to clients.
          </div>
        ) : (
          <>
            <FieldGroup title="Outbound proxy" fields={PROXY_FIELDS} outbound={outbound} onUpdate={updateField} disabled={disabled} />
            <FieldGroup title="Multiplexing" fields={MUX_FIELDS} outbound={outbound} onUpdate={updateField} disabled={disabled} />
          </>
        )}

        {protocol === 'wireguard' ? (
          <div className="form-note">WireGuard does not use streamSettings; any existing value is preserved.</div>
        ) : getStreamFieldGroups(protocol).map((group) => (
          <FieldGroup
            key={group.title}
            title={group.title}
            fields={group.fields}
            outbound={outbound}
            onUpdate={updateField}
            disabled={disabled}
          />
        ))}

          </>
        )}
      </div>
    );
  };

  return (
    <div className="form-stack">
      <EditorToolbar
        kind="outbound"
        mode={mode}
        description="Fields without a control here are kept. Advanced JSON5 edits them."
        formDisabled={Boolean(parsed.error)}
        onChange={setMode}
      />

      <TCPDialFields outbound={outbound} commit={commit} disabled={disabled} uiLanguage={uiLanguage} />
      {mode === 'visual' ? renderVisual() : (
        <Json5Editor
          value={typeof value === 'string' ? value : parsed.text}
          disabled={disabled}
          label="Advanced outbound JSON5"
          error={parsed.error}
          onChange={(next) => {
            if (!disabled) onChange?.(next);
          }}
        />
      )}
    </div>
  );
}
