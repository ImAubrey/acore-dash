import assert from 'node:assert/strict';
import test from 'node:test';
import { findLimitedLiveFlow, indexLiveFlowsBySource } from './limitedFlows.js';

test('matches a limited source endpoint to the unique live flow and respects target fields', () => {
  const detail = {
    id: '42',
    metadata: {
      sourceIP: '192.0.2.4', sourcePort: 40000,
      destinationIP: '203.0.113.1', destinationPort: 443, host: 'download.example'
    }
  };
  const other = {
    id: '142',
    metadata: { ...detail.metadata, destinationIP: '203.0.113.2', host: 'other.example' }
  };
  const bySource = indexLiveFlowsBySource({ connections: [{ details: [detail, other] }] });
  const bucket = { sourceIp: '192.0.2.4', sourcePort: 40000, triggerKey: 'srcIpSrcPort' };

  assert.equal(findLimitedLiveFlow({ ...bucket, destinationDomain: 'Download.Example.' }, bySource), detail);
  assert.equal(findLimitedLiveFlow(bucket, bySource), null);
  assert.equal(findLimitedLiveFlow({ ...bucket, triggerKey: 'ruleWide' }, bySource), null);
  assert.equal(findLimitedLiveFlow({ ...bucket, triggerKey: 'srcIpSrcPortDstPort' }, bySource), null);
  assert.equal(findLimitedLiveFlow({ ...bucket, triggerKey: 'fourTuple', destinationIp: '203.0.113.2', destinationPort: 443 }, bySource), other);
  assert.equal(findLimitedLiveFlow({ ...bucket, sourcePort: 40001 }, bySource), null);
});
