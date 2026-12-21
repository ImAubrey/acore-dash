const protocols = ['http', 'tls', 'quic', 'dns', 'fakedns', 'trojan'];
const canonical = value => {
  const name = String(value).trim().toLowerCase();
  if (name === 'ssl' || name === 'https') return 'tls';
  return name === 'fakedns+others' ? 'fakedns' : name;
};

export function SniffingFields({ inbound, onChange, disabled, uiLanguage }) {
  const zh = uiLanguage === 'zh';
  const sniff = inbound.sniffing ?? {};
  if (typeof sniff !== 'object' || Array.isArray(sniff)) return null;
  const enabled = sniff.enabled === true;
  const entries = Array.isArray(sniff.destOverride) ? sniff.destOverride
    : typeof sniff.destOverride === 'string' ? sniff.destOverride.split(',').filter(Boolean) : [];
  const selected = entries.map(canonical);
  const patch = changes => onChange({ ...inbound, sniffing: { ...sniff, ...changes } });
  const toggle = (name, checked) => {
    const next = checked ? [...entries, name] : entries.filter(entry => canonical(entry) !== name);
    patch({ destOverride: next });
  };
  return (
    <fieldset className="outbound-visual-group sniffing-fields" disabled={disabled}>
      <legend>{zh ? '嗅探域名的用途' : 'Sniffed domains'}</legend>
      <div className="outbound-visual-grid">
        <label className="outbound-visual-field">
          {zh ? '目标处理' : 'Destination handling'}
          <select value={!enabled ? 'off' : sniff.routeOnly ? 'route' : 'override'}
            onChange={event => patch(event.target.value === 'off'
              ? { enabled: false }
              : { enabled: true, routeOnly: event.target.value === 'route' })}>
            <option value="off">{zh ? '关闭' : 'Off'}</option>
            <option value="route">{zh ? '仅用于路由' : 'Route only'}</option>
            <option value="override">{zh ? '允许改写目标' : 'Allow destination override'}</option>
          </select>
        </label>
        {enabled && (
          <div className="outbound-visual-field">
            <span id="sniffing-protocols">{zh ? '适用协议' : 'Protocols'}</span>
            <div className="sniffing-protocols" role="group" aria-labelledby="sniffing-protocols">
              {protocols.map(name => (
                <label key={name}>
                  <input type="checkbox" checked={selected.includes(name)}
                    onChange={event => toggle(name, event.target.checked)} />
                  {name === 'fakedns' ? 'FakeDNS' : name.toUpperCase()}
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
      {enabled && <p className="dial-policy-note" role="status">
        {entries.length === 0
          ? (zh ? '请选择要使用嗅探域名的协议。' : 'Select a protocol to use its sniffed domain.')
          : sniff.routeOnly
            ? (zh ? '嗅探阶段保留真实目标 IP。FakeDNS 可恢复域名，路由重解析和出站竞速仍可能改变最终 IP。'
              : 'Sniffing keeps the original IP except for FakeDNS. Route lookups and TCP racing can still change the final IP.')
            : (zh ? '允许用嗅探域名替换连接目标。DNS 查询中的域名只用于路由。'
              : 'Sniffed names can replace the destination. Names from DNS queries are only used for routing.')}
      </p>}
    </fieldset>
  );
}
