import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PROTOCOL_EXAMPLES, formatProtocolDefinition, parseProtocolDraft } from './protocolDefinitions.js';

test('Protocol definitions render as lists in writable, changed, read-only, pending, conflict, unsupported and Chinese states', async () => {
  const server = await createServer({ root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false,
    esbuild: { jsx: 'automatic' }, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ProtocolDefinitionsEditor } = await server.ssrLoadModule('/src/features/rules/ProtocolDefinitionsCard.jsx');
    const texts = [formatProtocolDefinition(PROTOCOL_EXAMPLES[0].definition)];
    const snapshot = { version: 'v1', definitions: [PROTOCOL_EXAMPLES[0].definition], active: ['my-udp-protocol'], builtins: ['http', 'tls'], enabled: true, writable: true,
      builtinDefinitions: [{ schemaVersion: 1, protocol: 'tls', rules: [{ network: 'tcp', decoder: 'tls@1' }] }] };
    const base = { snapshot, texts, dirty: false, busy: '', error: null, parsed: parseProtocolDraft(texts), dispatch() {}, perform() {}, validate() {}, uiLanguage: 'en' };
    const render = changes => renderToStaticMarkup(createElement(ProtocolDefinitionsEditor, { editor: { ...base, ...changes }, openInfoModal() {} }));
    const button = (html, label) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find(match => match[2] === label)?.[1];

    // Both sets are lists of the shared rows; a built-in opens read-only when it has a definition.
    const clean = render({});
    assert.equal([...clean.matchAll(/class="entity-list protocol-list"/g)].length, 2);
    assert.match(clean, /my-udp-protocol<\/h4><span class="meta-pill firewall-action-pill speed">Active<\/span><span class="routing-protocol-chip">UDP<\/span><span class="meta-pill">1 rule</);
    assert.match(clean, /aria-label="Edit protocol definition 1"/); assert.match(clean, /aria-label="Delete protocol definition 1"/);
    assert.match(clean, /aria-label="Info for tls"/); assert.doesNotMatch(clean, /aria-label="Info for http"/);
    assert.equal(button(clean, 'Save &amp; apply'), undefined); assert.equal(button(clean, 'Undo'), undefined);

    const changedTexts = [formatProtocolDefinition(PROTOCOL_EXAMPLES[1].definition)];
    const changed = render({ texts: changedTexts, dirty: true, parsed: parseProtocolDraft(changedTexts) });
    assert.match(changed, /Unsaved/); assert.notEqual(button(changed, 'Undo'), undefined);
    assert.doesNotMatch(button(changed, 'Save &amp; apply'), /disabled/);
    assert.match(button(render({ texts: ['{'], dirty: true, parsed: parseProtocolDraft(['{']) }), 'Save &amp; apply'), /disabled/);
    const saving = render({ dirty: true, busy: 'save' });
    for (const label of ['Add protocol', 'Saving…']) assert.match(button(saving, label), /disabled/);
    assert.match(saving, /aria-label="Edit protocol definition 1" disabled/);

    const readOnly = render({ snapshot: { ...snapshot, writable: false } });
    assert.match(readOnly, /Read only/); assert.match(button(readOnly, 'Add protocol'), /disabled/);
    assert.match(readOnly, /aria-label="Info for my-udp-protocol"/); assert.doesNotMatch(readOnly, /aria-label="(Edit|Delete) /);
    const pending = render({ snapshot: { ...snapshot, pending: true } });
    assert.match(pending, /external changes/);
    assert.doesNotMatch(button(pending, 'Save &amp; apply'), /disabled/);
    const off = render({ snapshot: { ...snapshot, enabled: false } });
    assert.match(off, /sniffer.protocols/); assert.match(off, /Not active/);
    assert.match(render({ error: { code: 'conflict' }, dirty: true }), /draft is retained/);
    const unsupported = render({ error: { code: 'unsupported' }, snapshot: null, texts: [] });
    assert.match(unsupported, /does not support Protocol definitions/); assert.match(unsupported, /Try again/);
    assert.doesNotMatch(unsupported, /Built-in protocols/);
    // Without custom definitions nothing is said about detection.
    const none = render({ texts: [], parsed: parseProtocolDraft([]), snapshot: { ...snapshot, definitions: [], active: [], enabled: false } });
    assert.match(none, /No custom protocols/); assert.doesNotMatch(none, /sniffer.protocols/); assert.doesNotMatch(button(none, 'Add protocol'), /disabled/);
    assert.match(render({ uiLanguage: 'zh' }), /自定义协议/);
  } finally { await server.close(); }
});
