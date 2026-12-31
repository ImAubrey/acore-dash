import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DYNAMIC_RULE_TEMPLATE,
  formatDynamicRuleEffect,
  formatFamilyCount,
  getDynamicRuleRows,
  isShortcutToken,
  normalizeDynamicRuleFamilies,
  parseDynamicRulePosition,
  placeDynamicRuleFamilies,
  readDynamicRuleEntries,
  resolveDynamicRuleTarget,
  validateDynamicRuleEntry
} from './dynamicRuleEntries.js';

// Entries as an operator writes them.
const routingEntry = () => ({
  ruleTag: 'bt-source-quarantine',
  enable: true,
  trigger: { protocol: ['bittorrent'], inboundTag: ['tproxy-in'] },
  target: 'routing',
  action: 'insertRule',
  rule: { source: ['current-source-ip'], network: 'tcp,udp', outboundTag: 'slow-exit' },
  keepTime: '10m',
  maxInstances: 1024
});

const firewallEntry = () => ({
  ruleTag: 'game-pin',
  trigger: { domain: ['domain:example-game.com'], network: 'tcp' },
  target: 'firewall',
  rule: {
    source: ['current-source-ip'],
    ip: ['current-ip/24'],
    action: 'speed',
    speed: { key: 'srcIp', downloadBps: 1048576 }
  },
  keepTime: 'follow-flow+30s'
});

test('reads the section in both of its forms', () => {
  assert.deepEqual(readDynamicRuleEntries([routingEntry(), 'junk']), [routingEntry(), {}]);
  assert.deepEqual(readDynamicRuleEntries({ rules: [firewallEntry()], extra: true }), [firewallEntry()]);
  assert.deepEqual(readDynamicRuleEntries(null), []);
});

test('normalizes the dynamicRuleFamilies summary', () => {
  const [family, empty] = normalizeDynamicRuleFamilies([
    {
      ruleTag: 'quarantine',
      target: 'routing',
      keepTime: '10m',
      position: 'before default',
      detached: false,
      instances: 1024,
      maxInstances: 1024,
      degraded: true,
      degradedReason: 'maxInstances (1024) reached; new activations are dropped',
      dropped: 7,
      outboundTag: 'slow-exit'
    },
    { ruleTag: 'pin', target: 'firewall', instances: 0, maxInstances: 0 }
  ]);
  assert.equal(family.position, 'before default');
  assert.equal(family.degraded, true);
  assert.equal(family.dropped, 7);
  assert.equal(formatFamilyCount(family), '1024 / 1024');
  assert.equal(empty.position, 'first');
  assert.equal(formatFamilyCount(empty), '0');
});

test('says what a dynamic rule does', () => {
  assert.equal(formatDynamicRuleEffect({ outboundTag: 'slow-exit' }), '→ slow-exit');
  assert.equal(formatDynamicRuleEffect({ balancerTag: 'pool' }), '→ balancer:pool');
  assert.equal(formatDynamicRuleEffect({ action: 'speed' }), 'speed');
  assert.equal(formatDynamicRuleEffect(), '');
});

test('reads positions the way the runtime reports them', () => {
  assert.deepEqual(parseDynamicRulePosition(undefined), { label: 'first', error: '' });
  assert.equal(parseDynamicRulePosition('LAST').label, 'last');
  assert.equal(parseDynamicRulePosition('before:+default').label, 'before default');
  assert.equal(parseDynamicRulePosition({ after: 'lan' }).label, 'after lan');
  assert.match(parseDynamicRulePosition({ before: 'a', after: 'b' }).error, /only one of before and after/);
  assert.match(parseDynamicRulePosition('middle').error, /first, last/);
  assert.match(parseDynamicRulePosition('after:').error, /needs the ruleTag/);
  assert.match(parseDynamicRulePosition({ around: 'x' }).error, /not supported/);
});

test('infers the target from the rule template like infra/conf', () => {
  assert.deepEqual(resolveDynamicRuleTarget({ rule: { outboundTag: 'x' } }), { target: 'routing', error: '' });
  assert.deepEqual(resolveDynamicRuleTarget({ rule: { action: 'block' } }), { target: 'firewall', error: '' });
  assert.equal(resolveDynamicRuleTarget({ target: 'Firewall', rule: { action: 'block' } }).target, 'firewall');
  assert.match(resolveDynamicRuleTarget({ rule: { outboundTag: 'x', action: 'block' } }).error, /mixes/);
  assert.match(resolveDynamicRuleTarget({ target: 'routing', rule: { speed: { downloadBps: 1 } } }).error, /contradicts rule.speed/);
  assert.match(resolveDynamicRuleTarget({ rule: { network: 'tcp' } }).error, /target is required/);
  assert.match(resolveDynamicRuleTarget({ target: 'dns', rule: {} }).error, /unsupported target/);
});

test('recognizes shortcut tokens like app/dynamicrules', () => {
  for (const token of ['current', 'CURRENT_IP', 'current-ip/24', 'current/24/56', 'current-root-domain']) {
    assert.equal(isShortcutToken(token), true, token);
  }
  for (const literal of ['currently', 'current-1', 'domain:current', 10, null]) {
    assert.equal(isShortcutToken(literal), false, String(literal));
  }
});

test('accepts entries of both targets and the template', () => {
  assert.equal(validateDynamicRuleEntry(routingEntry()), '');
  assert.equal(validateDynamicRuleEntry(firewallEntry()), '');
  assert.equal(validateDynamicRuleEntry(DYNAMIC_RULE_TEMPLATE), '');
  const inferred = firewallEntry();
  delete inferred.target;
  assert.equal(validateDynamicRuleEntry(inferred), '');
  assert.equal(validateDynamicRuleEntry({ ...routingEntry(), position: { before: 'default' } }), '');
});

test('rejects dynamic rule entries the core would refuse', () => {
  const cases = [
    [{ ...routingEntry(), ruleTag: '' }, /ruleTag is required/],
    [{ ...routingEntry(), ruleTag: '+mark' }, /must not start with/],
    [{ ...routingEntry(), enable: 'no' }, /enable must be a boolean/],
    [{ ...routingEntry(), action: 'remove' }, /only insertRule/],
    [{ ...routingEntry(), trigger: {} }, /at least one match field/],
    [{ ...routingEntry(), trigger: { protocol: ['bittorrent'], outboundTag: 'x' } }, /trigger must not set outboundTag/],
    [{ ...routingEntry(), trigger: { protocol: ['bittorrent'], tcpConcurrent: false } }, /trigger must not set tcpConcurrent/],
    [{ ...routingEntry(), trigger: { source: ['current'] } }, /only valid inside rule/],
    [{ ...routingEntry(), rule: [] }, /rule must be an object/],
    [{ ...routingEntry(), rule: { source: ['current-source-ip'], network: 'tcp' } }, /requires rule.outboundTag/],
    [{ ...routingEntry(), rule: { ...routingEntry().rule, enable: false } }, /use the entry's enable/],
    [{ ...routingEntry(), rule: { source: ['current-source-ip', '10.0.0.1'], outboundTag: 'x' } }, /only value/],
    [{ ...firewallEntry(), rule: { ...firewallEntry().rule, action: 'trigger' } }, /mark, allow, block, limit or speed/],
    [{ ...routingEntry(), keepTime: undefined }, /keepTime is required/],
    [{ ...routingEntry(), keepTime: '10 minutes' }, /keepTime must be/],
    [{ ...routingEntry(), maxInstances: 0 }, /between 1 and 65536/],
    [{ ...routingEntry(), maxInstances: 70000 }, /between 1 and 65536/],
    [{ ...routingEntry(), position: 'middle' }, /first, last/]
  ];
  for (const [entry, pattern] of cases) {
    assert.match(validateDynamicRuleEntry(entry), pattern, JSON.stringify(entry));
  }
  assert.match(
    validateDynamicRuleEntry(routingEntry(), { otherRuleTags: ['bt-source-quarantine'] }),
    /already used/
  );
});

test('lines config entries up with the runtime family summaries', () => {
  const disabled = { ...routingEntry(), ruleTag: 'off', enable: false };
  const rows = getDynamicRuleRows(
    [routingEntry(), disabled, { ...firewallEntry(), position: 'after:lan' }],
    [
      { ruleTag: 'bt-source-quarantine', target: 'routing', instances: 2, maxInstances: 1024 },
      { ruleTag: 'off', target: 'routing', instances: 0, maxInstances: 1024 },
      { ruleTag: 'removed-in-draft', target: 'firewall', instances: 1, maxInstances: 8 }
    ]
  );
  assert.deepEqual(rows.map((row) => [row.index, row.entry?.ruleTag ?? null, row.family?.ruleTag ?? null]), [
    [0, 'bt-source-quarantine', 'bt-source-quarantine'],
    [1, 'off', null],
    [2, 'game-pin', null],
    [-1, null, 'off'],
    [-1, null, 'removed-in-draft']
  ]);
  const pin = rows[2].entry;
  assert.equal(pin.target, 'firewall');
  assert.equal(pin.action, 'speed');
  assert.equal(pin.position, 'after lan');
  assert.equal(rows[1].entry.enabled, false);
});

test('places attached families among the static rules of their module', () => {
  const families = [
    { ruleTag: 'top', target: 'routing', position: 'first', instances: 1, maxInstances: 8 },
    { ruleTag: 'q1', target: 'routing', position: 'before default', instances: 2, maxInstances: 8 },
    { ruleTag: 'q2', target: 'routing', position: 'before default' },
    { ruleTag: 'tail', target: 'routing', position: 'after lan' },
    { ruleTag: 'end', target: 'routing', position: 'last' },
    { ruleTag: 'gone', target: 'routing', position: 'before missing' },
    { ruleTag: 'cut', target: 'routing', position: 'after lan', detached: true },
    { ruleTag: 'fw', target: 'firewall', position: 'first' }
  ];
  const markers = placeDynamicRuleFamilies(families, [{ ruleTag: '+lan' }, { outboundTag: 'x' }, { ruleTag: 'default' }], 'routing');
  const tags = (list) => (list || []).map((family) => family.ruleTag);
  assert.deepEqual(tags(markers.first), ['top']);
  assert.deepEqual(tags(markers.before.get(2)), ['q1', 'q2']);
  assert.deepEqual(tags(markers.after.get(0)), ['tail']);
  assert.deepEqual(tags(markers.last), ['end']);
  assert.equal(markers.before.size + markers.after.size, 2);

  const firewall = placeDynamicRuleFamilies(families, [], 'firewall');
  assert.deepEqual(tags(firewall.first), ['fw']);
  assert.deepEqual(placeDynamicRuleFamilies(undefined, [], 'routing').first, []);
});
