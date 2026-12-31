import assert from 'node:assert/strict';
import test from 'node:test';
import { createNodeGroupHelpers } from './groupHelpers.js';

const outbounds = ['nuro', 'nb_random', 'hk', 'lzh-1', 'lzh-2'].map((tag) => ({ tag }));
const wan = { tag: 'o_wan', strategy: 'roundrobin', principleTargets: ['nuro'] };
const manual = { tag: 'select', strategy: 'fallback', overrideTarget: 'o_wan', currentTarget: 'nuro', principleTargets: ['hk', 'o_wan', 'nuro'] };
const home = { tag: 'home', strategy: 'roundrobin', fallbackTag: 'nb_random', currentTarget: 'lzh-2', principleTargets: ['lzh-1', 'lzh-2'] };

const inspect = (group, { statusByTag = {}, groupSelections = {}, selected } = {}) => {
  const helpers = createNodeGroupHelpers({ statusByTag, groupSelections, outbounds, groups: [wan, manual, home, group] });
  const candidates = helpers.getGroupCandidates(group);
  return {
    roles: Object.fromEntries(candidates.map((tag) => [tag, helpers.getCandidateRole(group, tag)])),
    inUse: helpers.getCandidatesInUse(group, candidates, selected)
  };
};

test('a fallback group has one primary, and every later candidate is a backup', () => {
  const group = { tag: 'cdn', strategy: 'fallback', currentTarget: 'nuro', principleTargets: ['o_wan', 'select', 'nuro'] };
  // All three end at nuro; the first of them is the one the core takes.
  assert.deepEqual(inspect(group), { roles: { o_wan: 'primary', select: 'backup', nuro: 'backup' }, inUse: ['o_wan'] });
});

test('a fallback group on its backup shows the backup in use', () => {
  const group = { tag: 'ytb', strategy: 'fallback', currentTarget: 'nuro', principleTargets: ['hk', 'o_wan', 'nuro'] };
  assert.deepEqual(inspect(group).inUse, ['o_wan']);
  assert.deepEqual(inspect({ ...group, overrideTarget: 'nuro' }).inUse, ['nuro']);
});

test('a balanced group has several primaries and keeps the fallback tag as backup', () => {
  assert.deepEqual(inspect(home), {
    roles: { 'lzh-1': 'primary', 'lzh-2': 'primary', nb_random: 'backup' }, inUse: ['lzh-2']
  });
  assert.deepEqual(inspect({ ...home, currentTarget: 'nb_random' }).inUse, ['nb_random']);
});

test('a balanced group without a fallback shares the traffic among what is up', () => {
  const group = { tag: 'lb', strategy: 'random', principleTargets: ['nuro', 'hk', 'lzh-1'] };
  const { roles, inUse } = inspect(group, { statusByTag: { hk: { alive: false } } });
  assert.deepEqual(Object.values(roles), ['primary', 'primary', 'primary']);
  assert.deepEqual(inUse, ['nuro', 'lzh-1']);
});

test('a tag that is both member and fallback is a primary', () => {
  const group = { tag: 'fast', strategy: 'roundrobin', fallbackTag: 'home', currentTarget: 'lzh-1', principleTargets: ['home'] };
  assert.deepEqual(inspect(group), { roles: { home: 'primary' }, inUse: ['home'] });
});

test('a group picked by hand has roles only when it has a fallback', () => {
  const group = { tag: 'jp', strategy: 'selector', manualSelectable: true, overrideTarget: 'hk', currentTarget: 'hk', principleTargets: ['nuro', 'hk'] };
  assert.deepEqual(inspect(group), { roles: { nuro: '', hk: '' }, inUse: ['hk'] });
  const guarded = { ...group, fallbackTag: 'nb_random' };
  assert.deepEqual(inspect(guarded).roles, { nuro: 'primary', hk: 'primary', nb_random: 'backup' });
  // The core leaves a pick that is down for the fallback.
  assert.deepEqual(inspect({ ...guarded, currentTarget: 'nb_random' }).inUse, ['nb_random']);
});

test('a nested group that takes one member at a time does not stand for its other members', () => {
  const group = { tag: 'outer', strategy: 'fallback', currentTarget: 'hk', principleTargets: ['select', 'hk'] };
  assert.deepEqual(inspect(group).inUse, ['hk']);
});
