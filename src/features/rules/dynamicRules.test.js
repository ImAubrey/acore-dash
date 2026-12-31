import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTriggerDuration,
  formatActiveTriggerBucket,
  getConfiguredDynamicRuleTriggers,
  getDynamicRuleLifetime,
  getFirewallTriggerDetail,
  getRemainingTtl,
  getVisibleTriggerBuckets,
  normalizeDynamicRules,
  normalizeActiveTriggers,
  parseKeepTime,
  validateFirewallTrigger
} from './dynamicRules.js';

const validTriggerRule = () => ({
  sourceIP: ['172.19.0.111'],
  network: 'icmp',
  ruleTag: 'icmp-burst-trigger',
  action: 'trigger',
  trigger: {
    mode: 'activeConnections',
    maxConnections: 9,
    sustain: '10s',
    blockSeconds: 60,
    dynamicRule: {
      sourceIP: ['172.19.0.111'],
      network: 'icmp',
      ruleTag: 'icmp-blackhole-echo',
      outboundTag: 'icmp-echo'
    }
  }
});

test('normalizes the runtime /rules dynamicRules snapshot', () => {
  const result = normalizeDynamicRules([{
    sourceRuleTag: 'icmp-burst-trigger',
    activatedAt: '2026-08-10T00:00:00Z',
    expiresAt: '2026-08-10T00:00:10Z',
    target: 'blackhole',
    rule: {
      ruleTag: 'icmp-blackhole-echo',
      outboundTag: 'blackhole'
    }
  }]);

  assert.equal(result.length, 1);
  assert.equal(result[0].sourceRuleTag, 'icmp-burst-trigger');
  assert.equal(result[0].ruleTag, 'icmp-blackhole-echo');
  assert.equal(result[0].target, 'blackhole');
});

test('normalizes and formats active firewall trigger buckets', () => {
  const result = normalizeActiveTriggers([{
    ruleId: '0000000000001234',
    ruleTag: 'udp-srcip-dstport-burst',
    key: 'srcIpDstPort',
    sourceIp: '192.168.69.92',
    destinationPort: 8030,
    mode: 'newConnections',
    count: 11,
    max: 10,
    blockedUntil: '2026-08-10T00:30:00Z'
  }]);

  assert.equal(result.length, 1);
  assert.equal(result[0].triggerKey, 'srcIpDstPort');
  assert.equal(result[0].count, 11);
  assert.equal(formatActiveTriggerBucket(result[0]), 'src=192.168.69.92 · dport=8030');
  assert.equal(formatActiveTriggerBucket({ triggerKey: 'ruleWide' }), 'Whole rule');
});

test('shows active bandwidth effects and connection blocks, and drops monitoring and expired buckets', () => {
  const receivedAt = Date.parse('2026-08-10T00:00:00Z');
  const bandwidth = { metric: 'bandwidth', effectAction: 'speed', direction: 'download', thresholdBps: 6250000, currentBps: 0 };
  const rulesData = {
    receivedAt,
    activeTriggers: [
      { ...bandwidth, ruleTag: 'monitoring', remainingMs: 0 },
      { ...bandwidth, ruleTag: 'limiting', effectActive: true, remainingMs: 60000 },
      { ...bandwidth, ruleTag: 'expired', effectActive: true, remainingMs: 500 },
      { ...bandwidth, ruleTag: 'inactive', effectActive: false, remainingMs: 60000 },
      { ...bandwidth, ruleTag: 'bandwidth-block', effectAction: 'block', remainingMs: 40000 },
      { ruleTag: 'connection-block', count: 11, max: 10, blockedUntil: '2026-08-10T00:01:00Z' }
    ]
  };

  const buckets = getVisibleTriggerBuckets(rulesData, receivedAt + 1000);
  assert.deepEqual(buckets.map((item) => item.ruleTag), ['limiting', 'bandwidth-block', 'connection-block']);
  assert.equal(buckets[0].effectAction, 'speed');
  assert.equal(buckets[0].ttl.remainingMs, 59000);
  assert.equal(buckets[2].count, 11);
  assert.deepEqual(getVisibleTriggerBuckets(rulesData, receivedAt + 60000), []);
});

test('formats a live and expired remaining TTL', () => {
  assert.deepEqual(
    getRemainingTtl('2026-08-10T00:01:05Z', Date.parse('2026-08-10T00:00:00Z')),
    { label: '1m 05s remaining', remainingMs: 65000, expired: false }
  );
  assert.equal(
    getRemainingTtl('2026-08-10T00:00:00Z', Date.parse('2026-08-10T00:00:01Z')).expired,
    true
  );
  assert.equal(getRemainingTtl(2000, 1000).label, '1s remaining');
});

test('extracts configured firewall trigger declarations', () => {
  const triggerRule = validTriggerRule();
  const entries = getConfiguredDynamicRuleTriggers({
    rules: [
      { action: 'block', domain: ['example.com'] },
      { match: { sourceIP: triggerRule.sourceIP }, ...triggerRule }
    ]
  });

  assert.equal(entries.length, 1);
  assert.equal(entries[0].index, 1);
  assert.equal(entries[0].source, '172.19.0.111');
  assert.equal(entries[0].target, 'icmp-echo');
  assert.equal(entries[0].detail, '>9 conn · all · hold 10s · → icmp-echo · ban 60s');
});

test('validates nested dynamicRule and backend duration fields', () => {
  assert.equal(validateFirewallTrigger(validTriggerRule()), '');

  const legacyTrigger = validTriggerRule();
  delete legacyTrigger.trigger.dynamicRule;
  assert.equal(validateFirewallTrigger(legacyTrigger), '');

  const keyedTrigger = validTriggerRule();
  keyedTrigger.trigger.key = 'srcIpDstPort';
  assert.match(validateFirewallTrigger(keyedTrigger), /only supports key=ruleWide/);

  delete keyedTrigger.trigger.dynamicRule;
  assert.equal(validateFirewallTrigger(keyedTrigger), '');

  const bothDurations = validTriggerRule();
  bothDurations.trigger.blockMinutes = 1;
  assert.match(validateFirewallTrigger(bothDurations), /cannot both be set/);

  const mixedSustain = validTriggerRule();
  mixedSustain.trigger.sustainSeconds = 2;
  assert.match(validateFirewallTrigger(mixedSustain), /cannot be combined/);

  const invalidSustain = validTriggerRule();
  invalidSustain.trigger.sustain = '2 seconds';
  assert.match(validateFirewallTrigger(invalidSustain), /positive duration/);

  const missingTarget = validTriggerRule();
  delete missingTarget.trigger.dynamicRule.outboundTag;
  assert.match(validateFirewallTrigger(missingTarget), /outboundTag or balancerTag/);

  const newConnections = validTriggerRule();
  newConnections.trigger.mode = 'newConnections';
  assert.match(validateFirewallTrigger(newConnections), /windowSeconds/);
});

test('accepts a download speed trigger grouped by source IP and source port', () => {
  const rule = {
    domain: ['geosite:category-download'],
    action: 'trigger',
    ruleTag: 'download-speed-limit-34',
    trigger: {
      metric: 'bandwidth',
      key: 'srcIpSrcPort',
      direction: 'download',
      thresholdBps: 6250000,
      sampleInterval: '1s',
      sustain: '10s',
      effect: {
        action: 'speed',
        duration: '1m',
        speed: { uploadBps: 0, downloadBps: 1048576, burstBytes: 65536 }
      }
    }
  };

  assert.equal(validateFirewallTrigger(rule), '');
  assert.equal(getFirewallTriggerDetail(rule), '>5.96 MiB/s down · srcIP+sport · hold 10s · → speed · for 1m');
  const flowRule = { ...rule, trigger: { ...rule.trigger, key: 'flow' } };
  assert.equal(validateFirewallTrigger(flowRule), '');
  assert.match(getFirewallTriggerDetail(flowRule), /per flow/);
  assert.match(validateFirewallTrigger({ ...flowRule, trigger: { ...flowRule.trigger, effect: { action: 'block', duration: '1m' } } }), /requires metric=bandwidth and effect.action=speed/);
  assert.match(validateFirewallTrigger({ ...rule, trigger: { ...rule.trigger, maxConnections: 5 } }), /maxConnections.*only valid/);

  const { sampleInterval, ...trigger } = rule.trigger;
  assert.equal(validateFirewallTrigger({ ...rule, trigger: {
    ...trigger,
    metric: 'bps',
    direction: 'down',
    sustain: '1500ms',
    effect: { ...trigger.effect, speed: { downloadBps: 1048576 } }
  } }), '');
  assert.match(validateFirewallTrigger({ ...rule, trigger: { ...rule.trigger, thresholdBps: 0 } }), /thresholdBps/);
  assert.match(validateFirewallTrigger({ ...rule, trigger: { ...rule.trigger, sampleInterval: '150ms' } }), /sampleInterval/);
  assert.match(validateFirewallTrigger({ ...rule, trigger: { ...rule.trigger, sustain: '1500ms' } }), /sample intervals/);
  assert.match(validateFirewallTrigger({ ...rule, trigger: {
    ...rule.trigger,
    effect: { ...rule.trigger.effect, speed: { downloadBps: 0 } }
  } }), /greater than zero/);
});

test('supports sustain duration strings and legacy alternatives', () => {
  assert.equal(formatTriggerDuration({ blockSeconds: 1 }), '1 second');
  assert.equal(formatTriggerDuration({ blockMinutes: 2 }), '2 minutes');
  assert.match(getFirewallTriggerDetail(validTriggerRule()), /→ icmp-echo/);

  const compactRule = validTriggerRule();
  compactRule.trigger.key = 'srcIpDstPort';
  compactRule.trigger.maxConnections = 10;
  compactRule.trigger.sustain = '2h';
  compactRule.trigger.blockSeconds = undefined;
  compactRule.trigger.blockMinutes = 30;
  delete compactRule.trigger.dynamicRule;
  assert.equal(
    getFirewallTriggerDetail(compactRule),
    '>10 conn · srcIP+dport · hold 2h · ban 30m'
  );

  compactRule.trigger.sustain = undefined;
  compactRule.trigger.sustainMinutes = 2;
  assert.match(getFirewallTriggerDetail(compactRule), /hold 2m/);

  compactRule.trigger.sustainMinutes = undefined;
  compactRule.trigger.sustainMinitues = 2;
  assert.equal(getFirewallTriggerDetail(compactRule), '>10 conn · srcIP+dport · ban 30m');
});

// Entries in the shape app/metrics writes for /rules/runtime.
const routingInstance = () => ({
  ruleTag: 'bt-source-quarantine',
  targetTag: 'slow-exit',
  outboundTag: 'slow-exit',
  activatedAt: '2026-12-12T03:00:00.123456789Z',
  expiresAt: '2026-12-12T03:10:00.123456789Z',
  remainingMs: 599000,
  id: 'dynamicRules:bt-source-quarantine:source=192.0.2.7',
  source: 'dynamicRules',
  target: 'routing',
  bindings: { source: '192.0.2.7' },
  keepTime: '10m',
  flows: 0,
  activations: 3,
  hits: 14
});

const firewallInstance = () => ({
  ruleTag: 'game-pin',
  activatedAt: '2026-12-12T03:00:00Z',
  remainingMs: 0,
  id: 'dynamicRules:game-pin:ip=198.51.100.0/24:source=192.0.2.7',
  source: 'dynamicRules',
  target: 'firewall',
  action: 'speed',
  bindings: { ip: '198.51.100.0/24', source: '192.0.2.7' },
  keepTime: 'follow-flow+30s',
  flows: 2,
  activations: 2,
  hits: 5
});

test('normalizes dynamicRules family instances next to trigger-activated rules', () => {
  const [legacy, routing, firewall] = normalizeDynamicRules([
    { sourceRuleTag: 'icmp-burst-trigger', ruleTag: 'icmp-blackhole', targetTag: 'blackhole', expiresAt: '2026-12-12T03:00:10Z' },
    routingInstance(),
    firewallInstance()
  ]);

  assert.equal(legacy.target, 'blackhole');
  assert.equal(legacy.source, undefined);

  assert.equal(routing.source, 'dynamicRules');
  assert.equal(routing.key, 'dynamicRules:bt-source-quarantine:source=192.0.2.7');
  assert.equal(routing.target, 'routing');
  assert.equal(routing.outboundTag, 'slow-exit');
  assert.deepEqual(routing.bindings, [{ field: 'source', value: '192.0.2.7' }]);
  assert.equal(routing.followFlow, false);
  assert.equal(routing.hits, 14);

  assert.equal(firewall.target, 'firewall');
  assert.equal(firewall.action, 'speed');
  assert.equal(firewall.followFlow, true);
  assert.equal(firewall.flows, 2);
  assert.deepEqual(firewall.bindings, [{ field: 'ip', value: '198.51.100.0/24' }, { field: 'source', value: '192.0.2.7' }]);
});

test('describes how long each dynamic rule stays', () => {
  const receivedAt = Date.parse('2026-12-12T03:00:01Z');
  const [routing, held] = normalizeDynamicRules([routingInstance(), firewallInstance()]);

  const timed = getDynamicRuleLifetime(routing, { now: receivedAt, snapshotAt: receivedAt });
  assert.equal(timed.state, 'timed');
  assert.equal(timed.label, '9m 59s remaining');

  // A held instance has no expiresAt and remainingMs 0: it must not read as expired.
  const holding = getDynamicRuleLifetime(held, { now: receivedAt, snapshotAt: receivedAt });
  assert.deepEqual(holding, { state: 'held', label: 'Held · 2 flows', expired: false, remainingMs: null });
  const one = getDynamicRuleLifetime({ ...held, flows: 1 }, { now: receivedAt, snapshotAt: receivedAt });
  assert.equal(one.label, 'Held · 1 flow');

  const lingering = { ...held, flows: 0, expiresAt: '2026-12-12T03:00:26Z', remainingMs: 25000 };
  const linger = getDynamicRuleLifetime(lingering, { now: receivedAt, snapshotAt: receivedAt });
  assert.equal(linger.state, 'linger');
  assert.equal(linger.label, 'Linger · 25s remaining');
  const over = getDynamicRuleLifetime(lingering, { now: receivedAt + 26000, snapshotAt: receivedAt });
  assert.equal(over.state, 'expired');
  assert.equal(over.label, 'Expired');

  // Trigger-activated rules keep counting down from the snapshot.
  const legacy = { expiresAt: '2026-12-12T03:00:10Z', remainingMs: 9000 };
  assert.equal(getDynamicRuleLifetime(legacy, { now: receivedAt, snapshotAt: receivedAt }).label, '9s remaining');
  assert.equal(getDynamicRuleLifetime({}, { now: receivedAt, snapshotAt: receivedAt }).label, 'No expiry');
});

test('parses the keepTime grammar', () => {
  assert.deepEqual(parseKeepTime('10m'), { followFlow: false, durationMs: 600000 });
  assert.deepEqual(parseKeepTime('follow-flow'), { followFlow: true, durationMs: 0 });
  assert.deepEqual(parseKeepTime('followFlow'), { followFlow: true, durationMs: 0 });
  assert.deepEqual(parseKeepTime('flow'), { followFlow: true, durationMs: 0 });
  assert.deepEqual(parseKeepTime('follow_flow+30s'), { followFlow: true, durationMs: 30000 });
  for (const bad of ['', '10', '10m+5s', 'follow-flow+', 'follow-flow+0s', 'forever']) {
    assert.equal(parseKeepTime(bad), null, bad);
  }
});
