import assert from 'node:assert/strict';
import test from 'node:test';
import { listDisplayOutbounds } from './displayOutbounds.js';
import { mergePolicyGroups } from './policyGroups.js';

test('policy groups list what the core reports first, then what is only configured', () => {
  const merged = mergePolicyGroups(
    [{ tag: 'auto', currentTarget: 'a' }, { tag: 'internal' }],
    [{ tag: 'new', selector: ['b'] }, { tag: 'auto' }, {}]
  );
  assert.deepEqual(merged.map(({ tag, configIndex, configOnly }) => [tag, configIndex, configOnly]), [
    ['auto', 1, false], ['internal', -1, false], ['new', 0, true]
  ]);
  assert.deepEqual(merged[2].principleTargets, ['b']);
  assert.deepEqual(mergePolicyGroups(null, null), []);
});

test('outbounds keep the order of the config, nest their sources and end with runtime ones', () => {
  const items = listDisplayOutbounds(
    [
      { tag: 'wan', protocol: 'freedom', sendThrough: [{ tag: 'wan-1', v4: '192.0.2.1' }, { tag: 'wan' }, {}] },
      { protocol: 'blackhole' }
    ],
    [{ tag: 'sub-b' }, { tag: 'wan-1' }, { tag: 'sub-a' }, { tag: 'wan' }]
  );
  assert.deepEqual(items.map((item) => [item.tag, item.configIndex]), [['wan', 0], ['', 1], ['sub-a', -1], ['sub-b', -1]]);
  assert.deepEqual(items[0].children.map((child) => [child.tag, child.outbound.sendThrough, child.configIndex]), [
    ['wan-1', '192.0.2.1', -1]
  ]);
  assert.equal(new Set(items.map((item) => item.key)).size, items.length);
});
