import assert from 'node:assert/strict';
import test from 'node:test';
import { findLimitedLiveFlow, indexLiveFlows } from './limitedFlows.js';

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
  const flows = indexLiveFlows({ connections: [{ details: [detail, other] }] });
  const bucket = { sourceIp: '192.0.2.4', sourcePort: 40000, triggerKey: 'srcIpSrcPort' };

  assert.equal(findLimitedLiveFlow({ ...bucket, destinationDomain: 'Download.Example.' }, flows), detail);
  assert.equal(findLimitedLiveFlow(bucket, flows), null);
  assert.equal(findLimitedLiveFlow({ ...bucket, triggerKey: 'ruleWide' }, flows), null);
  assert.equal(findLimitedLiveFlow({ ...bucket, triggerKey: 'srcIpSrcPortDstPort' }, flows), null);
  assert.equal(findLimitedLiveFlow({ ...bucket, triggerKey: 'fourTuple', destinationIp: '203.0.113.2', destinationPort: 443 }, flows), other);
  assert.equal(findLimitedLiveFlow({ ...bucket, sourcePort: 40001 }, flows), null);
});

test('uses the lifetime identifier for per-flow limits, even if the connection ID is reused', () => {
  const oldFlow = { id: '42', flowId: '9007199254740993' };
  const replacement = { id: '42', flowId: '9007199254740994' };
  const bucket = { triggerKey: 'flow', flowId: oldFlow.flowId };
  assert.equal(findLimitedLiveFlow(bucket, indexLiveFlows({ connections: [{ details: [oldFlow] }] })), oldFlow);
  assert.equal(findLimitedLiveFlow(bucket, indexLiveFlows({ connections: [{ details: [replacement] }] })), null);
});
