import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PROTOCOL_EXAMPLES, formatProtocolDefinition, parseProtocolDraft } from './protocolDefinitions.js';

test('Protocol editor renders writable, read-only, pending, conflict, unsupported and Chinese states', async () => {
  const server = await createServer({ root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false,
    esbuild: { jsx: 'automatic' }, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ProtocolDefinitionsEditor } = await server.ssrLoadModule('/src/features/rules/ProtocolDefinitionsCard.jsx');
    const texts = [formatProtocolDefinition(PROTOCOL_EXAMPLES[0].definition)];
    const snapshot = { version: 'v1', definitions: [PROTOCOL_EXAMPLES[0].definition], active: ['my-udp-protocol'], builtins: ['http', 'tls'], enabled: true, writable: true,
      builtinDefinitions: [{ schemaVersion: 1, protocol: 'tls', rules: [{ network: 'tcp', decoder: 'tls@1' }] }] };
    const base = { snapshot, texts, selected: 0, dirty: false, busy: '', error: null, notice: '', parsed: parseProtocolDraft(texts), dispatch() {}, perform() {}, uiLanguage: 'en' };
    const render = changes => renderToStaticMarkup(createElement(ProtocolDefinitionsEditor, { editor: { ...base, ...changes } }));
    const writable = render({ dirty: true });
    const button = (html, label) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find(match => match[2] === label)?.[1];
    assert.match(writable, /Unsaved changes/); assert.match(writable, /Built-in protocols/);
    assert.match(button(writable, 'tls'), /aria-pressed/); assert.equal(button(writable, 'http'), undefined);
    assert.match(writable, /Save &amp; apply/); assert.match(writable, /Format and limits/);
    const readOnly = render({ snapshot: { ...snapshot, writable: false } });
    assert.match(readOnly, /read-only definitions/);
    assert.match(readOnly, /<button[^>]*aria-label="Add protocol"[^>]*disabled/);
    for (const label of ['Validate', 'Save &amp; apply']) assert.match(button(readOnly, label), /disabled/);
    assert.match(button(render({}), 'Save &amp; apply'), /disabled/);
    assert.doesNotMatch(button(writable, 'Save &amp; apply'), /disabled/);
    const pending = render({ snapshot: { ...snapshot, pending: true } });
    assert.match(pending, /external changes/);
    assert.doesNotMatch(button(pending, 'Save &amp; apply'), /disabled/);
    assert.match(render({ snapshot: { ...snapshot, enabled: false } }), /sniffer.protocols/);
    assert.match(render({ error: { code: 'conflict' }, dirty: true }), /draft is retained/);
    assert.match(render({ error: { code: 'unsupported' }, snapshot: null }), /does not support Protocol definitions/);
    // Without custom definitions there is no empty editor, and nothing is said about them.
    const none = render({ texts: [], parsed: parseProtocolDraft([]), snapshot: { ...snapshot, definitions: [], active: [], enabled: false } });
    assert.doesNotMatch(none, /protocol-workspace|protocol-help/); assert.match(none, /aria-label="Add protocol"/);
    assert.match(render({ uiLanguage: 'zh' }), /自定义协议/);
    assert.match(render({ uiLanguage: 'zh', notice: 'validated' }), /尚未保存或应用/);
    assert.match(render({ notice: 'saved' }), /applied the definitions immediately/);
  } finally { await server.close(); }
});
