import assert from 'node:assert/strict';
import test from 'node:test';
import { queryRulePreview, rulePreviewSummary } from './rulePreviewApi.js';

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
