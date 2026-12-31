import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMIT_KEY_OPTIONS, SPEED_KEY_OPTIONS, TUPLE_KEY_OPTIONS, resolveLimitKey } from './firewallKeys.js';

test('names every limit key by its number and in every spelling the core takes', () => {
  const keys = [
    [0, 'srcIp'], [2, 'srcDstIp'], [4, 'dstPrefix'], [5, 'srcDstDomain'], [7, 'srcIpDstDomain'],
    [8, 'srcPort'], [9, 'srcIpSrcPort'], [10, 'srcPortDstIp'], [11, 'srcIpSrcPortDstIp'], [12, 'dstPort'],
    [13, 'srcIpDstPort'], [14, 'srcPortDstPort'], [15, 'srcIpSrcPortDstPort'], [16, 'dstIpDstPort'],
    [17, 'srcIpDstIpDstPort'], [18, 'srcPortDstIpDstPort'], [19, 'srcIpSrcPortDstIpDstPort'],
    ['src_ip_dst_port', 'srcIpDstPort'], ['srcIpDstIp', 'srcDstIp'], ['source-destination-ip', 'srcDstIp'],
    ['Source IP Destination Domain', 'srcIpDstDomain'], ['fourTuple', 'srcIpSrcPortDstIpDstPort'],
    ['4tuple', 'srcIpSrcPortDstIpDstPort']
  ];
  for (const [key, name] of keys) assert.equal(resolveLimitKey(key), name, String(key));
  assert.equal(resolveLimitKey('somethingNew'), 'somethingNew');
  assert.equal(resolveLimitKey(undefined), '');
});

test('every key the form offers is one the core knows by that name', () => {
  for (const { value } of [...LIMIT_KEY_OPTIONS, ...SPEED_KEY_OPTIONS]) assert.equal(resolveLimitKey(value), value);
  assert.equal(TUPLE_KEY_OPTIONS.length, 15);
  assert.deepEqual(SPEED_KEY_OPTIONS.map((option) => option.value), ['srcIp', 'dstIp', 'srcDstIp', 'srcPrefix', 'dstPrefix']);
});
