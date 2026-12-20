import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { parseConfigJson, formatConfigJson } from './configJson.js';
import { CONFIG_JSON5_EXTENSIONS, configJsonLinter } from './configJsonEditor.js';
import { parseDnsEditorText } from '../inbounds/dnsEditor.js';
import { parseOutboundValue } from '../nodes/outboundVisualHelpers.js';
import { parseRuleEditorJson } from '../rules/ruleVisualEditor.js';
import { parseSubscriptionValue } from '../subscriptions/subscriptionVisualHelpers.js';
import { parseProtocolDraft } from '../rules/protocolDefinitions.js';

const draft = `// 备注：保留 URL 和字符串中的注释符号
{
  /* 块注释 */ tag: 'proxy',
  url: 'https://example.test/config//path',
  note: '/* not a comment */',
  port: 0x1bb,
  domain: ['example.test',],
}`;

test('JSON5 configuration accepts comments and extended syntax without altering strings', () => {
  const parsed = parseConfigJson(draft);
  assert.equal(parsed.tag, 'proxy');
  assert.equal(parsed.port, 443);
  assert.equal(parsed.url, 'https://example.test/config//path');
  assert.equal(parsed.note, '/* not a comment */');
  assert.deepEqual(JSON.parse(JSON.stringify(parsed)), parsed);
  assert.deepEqual(parseConfigJson('{"legacy":true}'), { legacy: true });
});

test('all configuration form parsers accept the same JSON5 buffer', () => {
  const expected = parseConfigJson(draft);
  for (const [result, key] of [
    [parseDnsEditorText(draft), 'config'],
    [parseOutboundValue(draft), 'outbound'],
    [parseRuleEditorJson(draft), 'value'],
    [parseSubscriptionValue(draft), 'entry']
  ]) {
    assert.equal(result.error, '');
    assert.deepEqual(result[key], expected);
  }
});

test('formatting retains comments, values and JSON5 syntax', async () => {
  const formatted = await formatConfigJson(draft);
  assert.match(formatted, /\/\/ 备注/);
  assert.match(formatted, /\/\* 块注释 \*\//);
  assert.deepEqual(parseConfigJson(formatted), parseConfigJson(draft));
  assert.equal(await formatConfigJson(formatted), formatted);
  await assert.rejects(formatConfigJson('{port: }'), SyntaxError);
});

test('configuration rejects invalid syntax, executable expressions and lossy JSON numbers', () => {
  for (const text of ['{', '{a: undefined}', '{a: () => 1}', '{a: NaN}', '{a: -Infinity}', '{a: 1e999}']) {
    assert.throws(() => parseConfigJson(text), SyntaxError, text);
  }
});

test('editor validation agrees with saving and returns safe positions for EOF errors', () => {
  const lint = doc => configJsonLinter({ state: EditorState.create({ doc, extensions: CONFIG_JSON5_EXTENSIONS }) });
  assert.deepEqual(lint(draft), []);
  for (const text of ['', '{\n', '{port: NaN}', '{port: }']) {
    const errors = lint(text);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].severity, 'error');
    assert.ok(errors[0].from >= 0 && errors[0].to <= text.length);
  }
});

test('protocol JSON5 retains duplicate-key rejection with comments, escapes and trailing commas', () => {
  const text = `// custom protocol
  {schemaVersion: 1, protocol: 'example-udp', rules: [
    {network: 'udp', match: {at: 0, ascii: '/*test//*/'},},
  ],}`;
  assert.equal(parseProtocolDraft([text]).error, '');
  for (const duplicate of [
    '{a:1, "a":2}',
    "{'a':1, a:2,}",
    '{a:1, \\u0061:2}',
    '{a:1/* comment, } */, a:2}',
    '{a:{nested:1,// comment\n nested:2},}',
    '{a:[{nested:1, nested:2,}],}',
    '{a:1, "\\u0061":2}'
  ]) assert.match(parseProtocolDraft([duplicate]).error, /Duplicate JSON key/, duplicate);
});
