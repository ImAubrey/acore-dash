import { useState } from 'react';
import { CONFIG_JSON5_HINT, formatConfigJson } from '../common/configJson.js';
import { Dialog } from '../common/Dialog';
import { Json5Editor } from '../common/editorParts';
import { Select } from '../common/Select';
import { placeItem } from '../config/configTargets';
import { describeProtocolError, parseProtocolDraft, PROTOCOL_EXAMPLES, readProtocolName, startFromExample } from './protocolDefinitions';

function FormatHelp({ t }) {
  return (
    <details className="protocol-format-help">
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
  );
}

/**
 * Adds a protocol definition, or edits the one at `index`. The core tries them
 * in their order, so the position is chosen here as for a rule. `onSave` gets
 * all texts with this one in its place.
 */
export function ProtocolEditorDialog({ index = -1, closing, texts, builtins, t, onSave, onValidate, onClose }) {
  const editing = index >= 0;
  const newText = (example) => startFromExample(example, [...builtins, ...texts.map((text) => readProtocolName(text))]);
  const [example, setExample] = useState(0);
  const [text, setText] = useState(() => (editing ? texts[index] : newText(0)));
  const [after, setAfter] = useState(editing ? index : texts.length - 1);
  const [status, setStatus] = useState('');
  const [validating, setValidating] = useState(false);

  const changeText = (value) => {
    setText(value);
    setStatus('');
  };

  /** All definitions with this one among them, or null after saying what is wrong. */
  const readAll = () => {
    const next = placeItem(texts, text, { index, after });
    const { definitions, error } = parseProtocolDraft(next, builtins);
    if (!error) return { next, definitions };
    const own = `definitions[${next.indexOf(text)}]`;
    setStatus(error.startsWith(own) ? error.slice(own.length).replace(/^[.:]\s*/, '') : error);
    return null;
  };

  const format = async () => {
    try {
      const formatted = await formatConfigJson(text);
      setText((current) => (current === text ? formatted : current));
      setStatus('');
    } catch (error) {
      setStatus(`Invalid JSON5: ${error.message}`);
    }
  };

  const validate = async () => {
    const all = readAll();
    if (!all) return;
    setValidating(true);
    setStatus(t('Validating…', '校验中…'));
    try {
      await onValidate(all.definitions);
      setStatus(t('The core accepts it.', '内核校验通过。'));
    } catch (error) {
      setStatus(describeProtocolError(error, t));
    } finally {
      setValidating(false);
    }
  };

  const save = () => {
    const all = readAll();
    if (all) onSave(all.next);
  };

  return (
    <Dialog
      size="large"
      title={editing
        ? t(`Edit protocol definition #${index + 1}`, `编辑协议定义 #${index + 1}`)
        : t('Insert new protocol definition', '新增协议定义')}
      closing={closing}
      onClose={onClose}
      status={status}
      actions={(
        <>
          <button className="ghost" type="button" onClick={format}>{t('Format', '格式化')}</button>
          <button className="ghost" type="button" onClick={validate} disabled={validating}>{t('Validate', '校验')}</button>
          <button className="ghost" type="button" onClick={onClose}>{t('Cancel', '取消')}</button>
          <button className="primary" type="button" onClick={save} disabled={validating}>{t('Save', '保存')}</button>
        </>
      )}
    >
      <div className="form-grid">
        {editing ? null : (
          <label className="form-field">
            <span className="form-field-label">{t('Template', '模板')}</span>
            <Select
              value={example}
              onChange={(next) => {
                setExample(next);
                changeText(newText(next));
              }}
              options={PROTOCOL_EXAMPLES.map(({ label: [en, cn] }, value) => ({ value, label: t(en, cn) }))}
            />
          </label>
        )}
        <label className="form-field">
          <span className="form-field-label">{t('Position', '位置')}</span>
          <Select
            value={after}
            onChange={setAfter}
            options={[
              { value: -1, label: t('Top', '最前') },
              ...texts.map((other, position) => {
                const name = `${position + 1}. ${readProtocolName(other)}`;
                return { value: position, label: t(`After ${name}`, `在 ${name} 之后`) };
              })
            ]}
          />
        </label>
      </div>
      <Json5Editor value={text} minHeight="300px" onChange={changeText} label={t('Protocol definition JSON5', '协议定义 JSON5')} />
      <FormatHelp t={t} />
    </Dialog>
  );
}
