import assert from 'node:assert/strict';
import test from 'node:test';
import { findPreviewRuleIndex, queryRulePreview, rulePreviewSummary } from './rulePreviewApi.js';

const payload = { target: 'example.test', kind: 'domain', databases: [
  { file: 'geosite.dat', categories: ['web', 'cn'], references: [] },
  { file: 'ads.dat', categories: [], references: [] },
  { file: 'missing.dat', categories: [], references: [], error: 'file missing' }
] };

test('queries preserve authentication and cancellation and disable cached results', async () => {
  const controller = new AbortController();
  const data = await queryRulePreview('/api/rules/preview?target=example.test', {
    headers: { 'X-Access-Key': 'test-key' }, signal: controller.signal
  }, async (url, options) => {
    assert.equal(url, '/api/rules/preview?target=example.test');
    assert.equal(options.headers['X-Access-Key'], 'test-key');
    assert.equal(options.signal, controller.signal);
    assert.equal(options.cache, 'no-store');
    return Response.json(payload);
  });
  assert.deepEqual(data, payload);
});

test('summaries distinguish no references, no matches and partial/all failures', () => {
  assert.match(rulePreviewSummary(payload), /Matched 1 of 3.*1 could not/);
  assert.match(rulePreviewSummary({ kind: 'ip', databases: [] }), /No GeoIP databases are referenced/);
  assert.match(rulePreviewSummary({ ...payload, databases: [payload.databases[1]] }), /Matched 0 of 1/);
  assert.match(rulePreviewSummary({ ...payload, databases: [payload.databases[2]] }), /No databases could be queried/);
});

test('unsupported cores, denied requests, invalid input and HTML fallbacks give useful errors', async () => {
  for (const status of [404, 405, 501]) {
    await assert.rejects(queryRulePreview('/rules/preview', {}, async () => new Response('', { status })), /Update the connected core/);
  }
  for (const status of [401, 403]) {
    await assert.rejects(queryRulePreview('/rules/preview', {}, async () => new Response('', { status })), /access key/);
  }
  await assert.rejects(queryRulePreview('/rules/preview', {}, async () => Response.json({ error: 'invalid target' }, { status: 400 })), /invalid target/);
  await assert.rejects(queryRulePreview('/rules/preview', {}, async () => new Response('<html>SPA fallback</html>')), /API address and core version/);
  await assert.rejects(queryRulePreview('/rules/preview', {}, async () => Response.json({ kind: 'domain', target: 'x', databases: [{}] })), /invalid rule preview/);
});

test('cancelled requests propagate without being converted into query failures', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(queryRulePreview('/rules/preview', { signal: controller.signal }, async (_, { signal }) => {
    signal.throwIfAborted();
  }), { name: 'AbortError' });
});

test('rule navigation locates tagged rules after draft edits and reordering', () => {
  const baseline = [
    { ruleTag: 'web', domain: ['geosite:web'] },
    { ruleTag: 'ads', domain: ['geosite:ads'] }
  ];
  const draft = [{ ...baseline[1], outboundTag: 'block' }, baseline[0]];
  assert.equal(findPreviewRuleIndex({ ruleIndex: 2, ruleTag: 'ads' }, draft, baseline), 0);
  assert.equal(findPreviewRuleIndex({ ruleIndex: 1, ruleTag: 'web' }, draft, baseline), 1);
  assert.equal(findPreviewRuleIndex({ ruleIndex: 2, ruleTag: 'ads' }, [baseline[0]], baseline), -1);
});

test('rule navigation resolves anonymous and duplicate-tag rules without selecting unrelated rows', () => {
  const baseline = [
    { domain: ['geosite:web'] },
    { ruleTag: 'shared', domain: ['geosite:ads'] },
    { ruleTag: 'shared', ip: ['geoip:cn'] }
  ];
  const draft = [baseline[2], baseline[0], baseline[1]];
  assert.equal(findPreviewRuleIndex({ ruleIndex: 1 }, draft, baseline), 1);
  assert.equal(findPreviewRuleIndex({ ruleIndex: 2, ruleTag: 'shared' }, draft, baseline), 2);
  assert.equal(findPreviewRuleIndex({ ruleIndex: 3, ruleTag: 'shared' }, draft, baseline), 0);
  assert.equal(findPreviewRuleIndex({ ruleIndex: 1 }, [{ domain: ['geosite:other'] }], baseline), -1);
  assert.equal(findPreviewRuleIndex({ ruleIndex: 9 }, draft, baseline), -1);
  assert.equal(findPreviewRuleIndex({ ruleIndex: 2, ruleTag: 'shared' }, [baseline[2]], baseline), -1);
});
