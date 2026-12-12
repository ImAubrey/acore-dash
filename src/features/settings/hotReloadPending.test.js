import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  addPendingTarget,
  clearAppliedTargets,
  normalizePendingTargets,
  parsePendingTargets,
  resolveHotReloadTargets
} from './hotReloadPending.js';

test('nothing edited means the topbar hot reload has no targets', () => {
  assert.equal(resolveHotReloadTargets(), null);
  assert.equal(resolveHotReloadTargets({ pendingTargets: [] }), null);
  assert.equal(resolveHotReloadTargets({ pendingTargets: ['bogus'] }), null);
});

test('browser drafts arm a full hot reload', () => {
  assert.deepEqual(resolveHotReloadTargets({ hasRoutingDraft: true }), ['all']);
  assert.deepEqual(resolveHotReloadTargets({ hasFirewallDraft: true, pendingTargets: ['dns'] }), ['all']);
});

test('a DNS-only save reloads DNS only, anything else reloads everything', () => {
  assert.deepEqual(resolveHotReloadTargets({ pendingTargets: addPendingTarget([], 'dns') }), ['dns']);
  assert.deepEqual(addPendingTarget(['dns'], 'all'), ['all']);
  assert.deepEqual(addPendingTarget(['all'], 'dns'), ['all']);
  assert.deepEqual(addPendingTarget(['dns']), ['all']);
});

test('applied targets stop being pending', () => {
  assert.deepEqual(clearAppliedTargets(['dns'], ['dns']), []);
  assert.deepEqual(clearAppliedTargets(['all'], ['dns']), ['all']);
  assert.deepEqual(clearAppliedTargets(['all'], ['all']), []);
  assert.deepEqual(clearAppliedTargets(['dns'], ['all']), []);
});

test('stored pending state survives bad input', () => {
  assert.deepEqual(parsePendingTargets('["dns","DNS"," all "]'), ['all']);
  assert.deepEqual(parsePendingTargets('{oops'), []);
  assert.deepEqual(parsePendingTargets(null), []);
  assert.deepEqual(normalizePendingTargets('dns'), []);
});

test('the hot reload button exists only in the topbar, left of the node picker', async () => {
  const srcRoot = fileURLToPath(new URL('../../', import.meta.url));
  const entries = await readdir(srcRoot, { recursive: true });
  const users = [];
  for (const entry of entries) {
    if (!entry.endsWith('.jsx')) continue;
    const source = await readFile(`${srcRoot}/${entry}`, 'utf8');
    assert.doesNotMatch(source, /<HotReloadButton/, `${entry} has no page-level hot reload button`);
    if (source.includes('<HotReloadIconButton')) users.push(entry);
  }
  assert.deepEqual(users, ['features/layout/HeroHeader.jsx']);

  const hero = await readFile(`${srcRoot}/features/layout/HeroHeader.jsx`, 'utf8');
  const button = hero.indexOf('<HotReloadIconButton');
  const picker = hero.indexOf('className="hero-metrics-switch"');
  assert.ok(button >= 0 && button < picker, 'button is rendered before the saved-node select');
});
