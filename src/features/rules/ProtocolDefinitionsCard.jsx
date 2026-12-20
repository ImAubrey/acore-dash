import { CONFIG_JSON5_EXTENSIONS } from '../common/configJsonEditor.js';
import { CONFIG_JSON5_HINT, parseConfigJson, formatConfigJson } from '../common/configJson.js';
import { useEffect, useId, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { githubLight } from '@uiw/codemirror-theme-github';
import { formatProtocolDefinition, PROTOCOL_EXAMPLES } from './protocolDefinitions';
import { useProtocolDefinitions } from './ProtocolDefinitionsContext';
import './protocolDefinitions.css';

const extensions = CONFIG_JSON5_EXTENSIONS;
const nameOf = (text, fallback) => { try { return parseConfigJson(text)?.protocol || fallback; } catch { return fallback; } };

export function ProtocolDefinitionsCard() {
  const editor = useProtocolDefinitions();
  if (!editor) return null;
  return <ProtocolDefinitionsEditor key={editor.scope} editor={editor} />;
}

export function ProtocolDefinitionsEditor({ editor }) {
  const { snapshot, texts, selected, dirty, busy, error, notice, parsed, dispatch, perform, uiLanguage } = editor;
  const zh = uiLanguage?.startsWith('zh');
  const t = (en, cn) => zh ? cn : en;
  const heading = useId();
  const help = useId();
  const [confirmation, setConfirmation] = useState('');
  const [builtin, setBuiltin] = useState('');
  useEffect(() => { setConfirmation(''); setBuiltin(''); }, [snapshot]);
  const writable = snapshot?.writable && !busy;
  const selectedText = texts[selected];
  const addExample = index => {
    const definition = structuredClone(PROTOCOL_EXAMPLES[index].definition);
    const names = [...(snapshot?.builtins || []), ...texts.map(text => nameOf(text, ''))];
    const original = definition.protocol;
    let suffix = 2;
    while (names.includes(definition.protocol)) definition.protocol = `${original}-${suffix++}`;
    dispatch({ type: 'add', definition });
    setConfirmation('');
  };
  const errorText = error?.code === 'unsupported'
    ? t('This core does not support Protocol definitions. Update the connected core to use the editor.', '当前内核不支持 Protocol 定义，请更新连接的内核后使用编辑器。')
    : error?.code === 'conflict'
      ? t('The configuration changed on the core (409). Your draft is retained. Copy your edits before reloading the latest version.', '内核配置已变更（409）。草稿已保留，请复制修改后再重新加载最新版本。')
      : error?.code === 'access'
        ? t('Access denied. Check this node’s access key and write permissions.', '访问被拒绝，请检查该节点的访问密钥和写入权限。')
        : error?.message;
  return <article className="group-card protocol-definitions-card" aria-labelledby={heading} aria-busy={Boolean(busy)}>
    <header className="protocol-card-header">
      <div><h3 id={heading}>{t('Protocol definitions', 'Protocol 协议定义')}</h3>
        <p className="group-meta">{t('Identify payloads, then use the protocol name in routing or firewall rules.', '先识别载荷，再在路由或防火墙规则中使用协议名。')}</p>
      </div>
      <div className="protocol-card-actions">
        {dirty && <span className="protocol-draft-badge">{t('Unsaved changes', '未保存变更')}</span>}
        <button type="button" className="ghost small" disabled={Boolean(busy)} onClick={() => dirty ? setConfirmation('reload') : perform('load')}>
          {busy === 'load' ? t('Loading…', '加载中…') : t('Reload definitions', '重新加载定义')}</button>
      </div>
    </header>
    <p className="protocol-help">{t('Definitions contain byte matches and packet sequences only. Domains, IP addresses and policy actions belong in separate rules.', '定义仅包含字节匹配和数据包序列；域名、IP 地址和策略动作在独立规则中配置。')}</p>
    {errorText && <p className="protocol-error" role="alert">{errorText}</p>}
    {notice && <p className="protocol-notice" role="status">{notice === 'saved'
      ? t('Saved. The core applied the definitions immediately.', '已保存，内核已即时应用定义。')
      : t('Validation passed. Nothing has been saved or applied.', '校验通过，尚未保存或应用。')}</p>}
    {snapshot && <>
      <div className="protocol-summary"><span>{t('Custom', '自定义')} {texts.length}</span>
        <span>{t('Active', '已启用')} {snapshot.active.length}</span>
        <span>{snapshot.writable ? t('Writable', '可编辑') : t('Read only', '只读')}</span>
        <span className="mono protocol-version" title={snapshot.version}>{t('Version', '版本')} {snapshot.version}</span>
      </div>
      {!snapshot.writable && <p className="protocol-help">{t('This node exposes read-only definitions. Editing, validation and saving are unavailable.', '该节点的定义为只读，无法编辑、校验或保存。')}</p>}
      {snapshot.pending && <p className="protocol-help">{t('The file has external changes that are not active. Save & apply activates the current definitions, even without edits.', '文件存在尚未激活的外部修改。即使内容未改动，也可点击“保存并应用”激活当前定义。')}</p>}
      {!snapshot.enabled && <p className="protocol-help">{t('Custom detection is disabled. Add custom to an explicit sniffer.protocols list and remove custom from excludeProtocols; an omitted protocol list enables custom detection automatically.', '自定义识别未启用：在显式 sniffer.protocols 白名单中加入 custom，并从 excludeProtocols 移除 custom；省略协议白名单时会自动启用。')}</p>}
      <div className="protocol-workspace">
        <aside className="protocol-definition-sidebar" aria-label={t('Custom protocol definitions', '自定义协议列表')}>
          <div className="protocol-list-heading"><strong>{t('Custom definitions', '自定义定义')}</strong>
            <button type="button" className="primary small" disabled={!writable} onClick={() => addExample(0)}>{t('Add protocol', '新增协议')}</button></div>
          <div className="protocol-definition-list">
            {texts.length === 0 && <p className="protocol-help">{t('No custom definitions. Add a protocol or start from an example.', '暂无自定义定义，可新增协议或从示例开始。')}</p>}
            {texts.map((text, index) => {
              const name = nameOf(text, t(`Draft ${index + 1}`, `草稿 ${index + 1}`));
              const active = snapshot.enabled && snapshot.active.includes(name);
              return <button type="button" key={index} className={`protocol-definition-item${selected === index ? ' is-selected' : ''}`}
                aria-pressed={selected === index} disabled={Boolean(busy)} onClick={() => { dispatch({ type: 'select', index }); setConfirmation(''); }}>
                <strong className="mono">{String(name)}</strong><small>{active ? t('Active on core', '内核已启用') : t('Not active on core', '内核未启用')}</small>
              </button>;
            })}
          </div>
          <label className="protocol-example-picker"><span>{t('Start from example', '从示例新增')}</span>
            <select disabled={!writable} value="" onChange={event => { if (event.target.value !== '') addExample(Number(event.target.value)); }}>
              <option value="">{t('Choose an example…', '选择示例…')}</option>
              {PROTOCOL_EXAMPLES.map((example, index) => <option key={index} value={index}>{example.label[zh ? 1 : 0]}</option>)}
            </select>
          </label>
        </aside>
        <section className="protocol-source-editor" aria-label={t('Definition editor', '定义编辑器')}>
          {selectedText !== undefined ? <>
            <div className="protocol-source-toolbar"><strong>{t('Definition JSON5', '定义 JSON5')}</strong>
              <div className="protocol-card-actions">
                <button type="button" className="ghost small" disabled={!writable || Boolean(parsed.error)} onClick={async () => {
                  if (!parsed.error) {
                    try {
                      const text = await formatConfigJson(selectedText);
                      dispatch({ type: 'edit', index: selected, text, expectedText: selectedText });
                    } catch (error) {
                      dispatch({ type: 'error', error });
                    }
                  }
                }}>{t('Format JSON5', '格式化 JSON5')}</button>
                <button type="button" className="ghost small protocol-delete" disabled={!writable} onClick={() => setConfirmation('delete')}>{t('Delete definition', '删除定义')}</button>
              </div>
            </div>
            <p className="protocol-help">{t(CONFIG_JSON5_HINT, 'JSON5 支持 // 和 /* */ 注释、尾逗号、单引号及无引号键名。内核仅保存配置值，重新加载或用可视化表单修改字段后不保留注释。')}</p>
            <CodeMirror value={selectedText} minHeight="300px" maxHeight="520px" extensions={extensions} theme={githubLight}
              editable={Boolean(writable)} aria-label={t('Protocol definition JSON5', '协议定义 JSON5')} aria-describedby={help}
              onChange={text => dispatch({ type: 'edit', index: selected, text })} />
          </> : <p className="protocol-help">{t('Select or add a definition to edit its identification rules.', '选择或新增定义，以编辑协议识别规则。')}</p>}
        </section>
      </div>
      <details className="protocol-format-help" id={help}>
        <summary>{t('Format and limits', '格式与限制')}</summary>
        <p>{t('Required: schemaVersion: 1, protocol, rules. Optional: revision (1–2147483647). Names: 1–63 lowercase letters, digits and hyphens; start with a letter. Built-ins, aliases and all names starting with pcdn are reserved.', '必填：schemaVersion: 1、protocol、rules；可选：revision（1–2147483647）。名称为 1–63 个小写字母、数字或连字符，必须以字母开头。内置名称、别名和所有以 pcdn 开头的名称均为保留名。')}</p>
        <p>{t('1–16 rules per definition. Use network: tcp or udp with match; UDP also supports sequence with 2–8 packet expressions. Rules are alternatives; all / any / not combine expressions. Offsets start at 0. Maximum depth: 8; definition: 64 KiB; complete set: 4 MiB.', '每个定义 1–16 条规则。network 为 tcp 或 udp，并包含 match；UDP 也支持由 2–8 个包表达式组成的 sequence。规则之间为或关系；all / any / not 用于组合表达式。偏移从 0 开始，深度最多 8 层，单个定义上限 64 KiB，整组上限 4 MiB。')}</p>
        <ul>
          <li><code>{'{at, hex} / {at, ascii}'}</code> — {t('1–64 bytes; hex uses pairs, ASCII excludes NUL.', '1–64 字节；hex 为成对十六进制，ASCII 不含 NUL。')}</li>
          <li><code>{'{minBytes, maxBytes?}'}</code> — {t('payload length, 1–65535.', '载荷长度，1–65535。')}</li>
          <li><code>{'{at, read, mask?, eq} / {at, read, mask?, in: [...]} / {at, read, mask?, range: [min,max]}'}</code></li>
          <li><code>{'{lengthAt, read, add} / {at, until, limit} / {start, lengthAt, read, limit, findHex}'}</code></li>
          <li><code>{'{all: [...]} / {any: [...]} / {not: {...}}'}</code> — {t('all / any: 1–16 expressions.', 'all / any：1–16 个表达式。')}</li>
        </ul>
        <p>{t('read: u8, u16be, u16le, u32be, u32le. at / start / lengthAt: 0–65534; limit: 1–65535; until: 0–255. Custom decoder, emit and derived from rules are unavailable.', 'read：u8、u16be、u16le、u32be、u32le。at / start / lengthAt：0–65534；limit：1–65535；until：0–255。不支持自定义 decoder、emit 和 from 派生规则。')}</p>
      </details>
      {parsed.error && <p className="protocol-error" role="alert">{t('Draft validation:', '草稿校验：')} {parsed.error}</p>}
      {confirmation && <div className="protocol-confirmation" role="group" aria-label={t('Confirm draft action', '确认草稿操作')}>
        <p>{confirmation === 'delete' ? t('Delete this definition from the draft? Save to apply the deletion. Check rules that reference its name.', '从草稿删除此定义？保存后才会生效，请检查引用该名称的规则。')
          : t('Discard all unsaved Protocol changes?', '放弃所有未保存的 Protocol 变更？')}</p>
        <button type="button" className="ghost small" onClick={() => setConfirmation('')}>{t('Cancel', '取消')}</button>
        <button type="button" className="primary small" onClick={() => {
          if (confirmation === 'delete') dispatch({ type: 'delete', index: selected });
          else if (confirmation === 'reload') perform('load');
          else dispatch({ type: 'discard' });
          setConfirmation('');
        }}>{t('Confirm', '确认')}</button>
      </div>}
      <footer className="protocol-save-bar">
        <p className="protocol-help">{t('Drafts stay in this tab when switching pages or nodes. Save applies the complete set immediately; no core reload is required.', '切换页面或节点时草稿会保留在当前标签页。保存会立即应用整组定义，无需重载内核。')}</p>
        <div className="protocol-card-actions">
          <button type="button" className="ghost small" disabled={!dirty || Boolean(busy)} onClick={() => setConfirmation('discard')}>{t('Discard changes', '放弃变更')}</button>
          <button type="button" className="ghost small" disabled={!writable || Boolean(parsed.error)} onClick={() => perform('validate')}>{busy === 'validate' ? t('Validating…', '校验中…') : t('Validate', '校验')}</button>
          <button type="button" className="primary small" disabled={!writable || (!dirty && !snapshot.pending) || Boolean(parsed.error)} onClick={() => perform('save')}>{busy === 'save' ? t('Saving…', '保存中…') : t('Save & apply', '保存并应用')}</button>
        </div>
      </footer>
      <details className="protocol-builtins">
        <summary>{t('Built-in protocols', '内置协议')} ({snapshot.builtins.length}) · {t('Read only', '只读')}</summary>
        <p className="protocol-help">{t('Reserved names cannot be overridden. Built-in decoder and derived rules are provided for reference only.', '保留名称不能覆盖。内置 decoder 和派生规则仅供只读参考。')}</p>
        <div className="protocol-builtin-names">{snapshot.builtins.map(name => <code key={name}>{name}</code>)}</div>
        {snapshot.builtinDefinitions?.length > 0 && <>
          <label className="protocol-example-picker"><span>{t('View built-in definition', '查看内置定义')}</span>
            <select value={builtin} onChange={event => setBuiltin(event.target.value)}>
              <option value="">{t('Choose a built-in…', '选择内置协议…')}</option>
              {snapshot.builtinDefinitions.map((definition, index) => <option key={index} value={String(index)}>{definition.protocol}</option>)}
            </select>
          </label>
          {builtin !== '' && <pre className="protocol-builtin-source" tabIndex={0} aria-label={t('Read-only built-in definition', '只读内置定义')}>{formatProtocolDefinition(snapshot.builtinDefinitions[Number(builtin)])}</pre>}
        </>}
      </details>
    </>}
  </article>;
}
