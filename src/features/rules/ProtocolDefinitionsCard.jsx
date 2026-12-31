import { CONFIG_JSON5_EXTENSIONS } from '../common/configJsonEditor.js';
import { CONFIG_JSON5_HINT, parseConfigJson, formatConfigJson } from '../common/configJson.js';
import { Select } from '../common/Select';
import { useEffect, useId, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { githubLight } from '@uiw/codemirror-theme-github';
import { formatProtocolDefinition, PROTOCOL_EXAMPLES } from './protocolDefinitions';
import { useProtocolDefinitions } from './ProtocolDefinitionsContext';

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
  const builtinDefinitions = new Map((snapshot?.builtinDefinitions || []).map(definition => [definition.protocol, definition]));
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
  return <div className="protocol-definitions">
    <article className="group-card" aria-labelledby={heading} aria-busy={Boolean(busy)}>
      <header className="group-header">
        <div className="rule-list-title">
          <h3 id={heading}>{t('Custom definitions', '自定义协议')}</h3>
          {snapshot && <span className="rule-count">{texts.length}</span>}
          {snapshot && !snapshot.writable && <span className="pill" title={t('This node exposes read-only definitions.', '该节点的定义为只读。')}>{t('Read only', '只读')}</span>}
          {dirty && <span className="pill warning-pill">{t('Unsaved changes', '未保存变更')}</span>}
        </div>
        <div className="group-actions">
          <button type="button" className="ghost" disabled={Boolean(busy)} onClick={() => dirty ? setConfirmation('reload') : perform('load')}>
            {busy === 'load' ? t('Loading…', '加载中…') : t('Reload', '重新加载')}</button>
          {snapshot && <>
            {dirty && <button type="button" className="ghost" disabled={Boolean(busy)} onClick={() => setConfirmation('discard')}>{t('Discard changes', '放弃变更')}</button>}
            <Select className="protocol-add" disabled={!writable} value="" onChange={addExample}
              ariaLabel={t('Add protocol', '新增协议')} placeholder={t('Add protocol', '新增协议')}
              options={PROTOCOL_EXAMPLES.map((example, index) => ({ value: index, label: example.label[zh ? 1 : 0] }))} />
            <button type="button" className="ghost" disabled={!writable || Boolean(parsed.error)} onClick={() => perform('validate')}>{busy === 'validate' ? t('Validating…', '校验中…') : t('Validate', '校验')}</button>
            <button type="button" className="primary" title={t('Applies the complete set immediately, without a core reload', '立即应用整组定义，无需重载内核')}
              disabled={!writable || (!dirty && !snapshot.pending) || Boolean(parsed.error)} onClick={() => perform('save')}>{busy === 'save' ? t('Saving…', '保存中…') : t('Save & apply', '保存并应用')}</button>
          </>}
        </div>
      </header>
      {errorText && <p className="protocol-error" role="alert">{errorText}</p>}
      {notice && <p className="protocol-notice" role="status">{notice === 'saved'
        ? t('Saved. The core applied the definitions immediately.', '已保存，内核已即时应用定义。')
        : t('Validation passed. Nothing has been saved or applied.', '校验通过，尚未保存或应用。')}</p>}
      {snapshot?.pending && <p className="protocol-help">{t('The file has external changes that are not active. Save & apply activates them.', '文件有尚未激活的外部修改，点击“保存并应用”即可激活。')}</p>}
      {snapshot && !snapshot.enabled && texts.length > 0 && <p className="protocol-help">{t('Custom detection is off. Add custom to sniffer.protocols and remove it from excludeProtocols.', '自定义识别未启用：在 sniffer.protocols 中加入 custom，并从 excludeProtocols 移除。')}</p>}
      {parsed.error && <p className="protocol-error" role="alert">{t('Draft validation:', '草稿校验：')} {parsed.error}</p>}
      {confirmation && <div className="protocol-confirmation" role="group" aria-label={t('Confirm draft action', '确认草稿操作')}>
        <p>{confirmation === 'delete' ? t('Delete this definition from the draft? Save to apply the deletion. Check rules that reference its name.', '从草稿删除此定义？保存后才会生效，请检查引用该名称的规则。')
          : t('Discard all unsaved Protocol changes?', '放弃所有未保存的 Protocol 变更？')}</p>
        <button type="button" className="ghost" onClick={() => setConfirmation('')}>{t('Cancel', '取消')}</button>
        <button type="button" className="primary" onClick={() => {
          if (confirmation === 'delete') dispatch({ type: 'delete', index: selected });
          else if (confirmation === 'reload') perform('load');
          else dispatch({ type: 'discard' });
          setConfirmation('');
        }}>{t('Confirm', '确认')}</button>
      </div>}
      {snapshot && selectedText !== undefined && <div className="protocol-workspace">
        <div className="protocol-definition-list" role="group" aria-label={t('Custom definitions', '自定义协议')}>
          {texts.map((text, index) => {
            const name = nameOf(text, t(`Draft ${index + 1}`, `草稿 ${index + 1}`));
            const active = snapshot.enabled && snapshot.active.includes(name);
            return <button type="button" key={index} className={`protocol-definition-item${selected === index ? ' is-selected' : ''}`}
              aria-pressed={selected === index} disabled={Boolean(busy)} onClick={() => { dispatch({ type: 'select', index }); setConfirmation(''); }}>
              <strong className="mono">{String(name)}</strong><small>{active ? t('Active on core', '内核已启用') : t('Not active on core', '内核未启用')}</small>
            </button>;
          })}
        </div>
        <section className="protocol-source-editor" aria-label={t('Definition editor', '定义编辑器')}>
          <div className="protocol-source-toolbar"><strong>JSON5</strong>
            <div className="group-actions">
              <button type="button" className="ghost" disabled={!writable || Boolean(parsed.error)} onClick={async () => {
                if (!parsed.error) {
                  try {
                    const text = await formatConfigJson(selectedText);
                    dispatch({ type: 'edit', index: selected, text, expectedText: selectedText });
                  } catch (error) {
                    dispatch({ type: 'error', error });
                  }
                }
              }}>{t('Format JSON5', '格式化 JSON5')}</button>
              <button type="button" className="ghost danger-text" disabled={!writable} onClick={() => setConfirmation('delete')}>{t('Delete definition', '删除定义')}</button>
            </div>
          </div>
          <CodeMirror value={selectedText} minHeight="300px" maxHeight="520px" extensions={extensions} theme={githubLight}
            editable={Boolean(writable)} aria-label={t('Protocol definition JSON5', '协议定义 JSON5')} aria-describedby={help}
            onChange={text => dispatch({ type: 'edit', index: selected, text })} />
          <details className="protocol-format-help" id={help}>
            <summary>{t('Format and limits', '格式与限制')}</summary>
            <p>{t(CONFIG_JSON5_HINT, 'JSON5 支持 // 和 /* */ 注释、尾逗号、单引号及无引号键名。内核仅保存配置值，重新加载或用可视化表单修改字段后不保留注释。')}</p>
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
        </section>
      </div>}
    </article>
    {snapshot && <article className="group-card">
      <header className="group-header">
        <div className="rule-list-title">
          <h3>{t('Built-in protocols', '内置协议')}</h3>
          <span className="rule-count">{snapshot.builtins.length}</span>
        </div>
      </header>
      <div className="protocol-builtin-names">
        {snapshot.builtins.map(name => builtinDefinitions.has(name)
          ? <button type="button" key={name} aria-pressed={builtin === name} onClick={() => setBuiltin(builtin === name ? '' : name)}>{name}</button>
          : <span key={name} title={t('No definition to show', '没有可查看的定义')}>{name}</span>)}
      </div>
      {builtin !== '' && <pre className="protocol-builtin-source" tabIndex={0} aria-label={t('Read-only built-in definition', '只读内置定义')}>{formatProtocolDefinition(builtinDefinitions.get(builtin))}</pre>}
    </article>}
  </div>;
}
