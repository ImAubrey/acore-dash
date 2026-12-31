import assert from 'node:assert/strict';
import test from 'node:test';
import { findSubscriptionStatus, getDatabaseVersion, readSubscriptionStatus } from './subscriptionStatus.js';

const status = readSubscriptionStatus({
  outbound: [{ name: 'feed', url: 'https://feed.example/a' }],
  database: [
    { type: 'geosite', file: 'geosite.dat', url: 'https://db.example/site' },
    { type: 'geosite', file: 'block.dat', url: 'https://db.example/site' },
    { type: 'geoip', file: 'geoip.dat', url: 'https://db.example/ip' }
  ]
});

test('a report belongs to the entry with its address, type and file', () => {
  const file = (entry) => findSubscriptionStatus(status.databases, entry)?.file;
  assert.equal(file({ type: 'GeoIP', url: ' https://db.example/ip ' }), 'geoip.dat');
  assert.equal(file({ type: 'geosite', file: 'block.dat', url: 'https://db.example/site' }), 'block.dat');
  assert.equal(file({ type: 'geoip', url: 'https://db.example/new' }), undefined);
  assert.equal(findSubscriptionStatus(status.outbounds, { url: 'https://feed.example/a' }).name, 'feed');
  assert.equal(findSubscriptionStatus(readSubscriptionStatus(null).outbounds, { url: '' }), null);
});

test('a version is the release, else the day of publishing, else the checksum', () => {
  const known = { release: '202612310511', publishedAt: '2026-12-31T05:15:12Z', sha256: 'bea523e162740139b3d6' };
  assert.equal(getDatabaseVersion(known), '202612310511');
  assert.equal(getDatabaseVersion({ ...known, release: undefined }), '2026-12-31');
  assert.equal(getDatabaseVersion({ sha256: known.sha256 }), 'sha256 bea523e16274');
  assert.equal(getDatabaseVersion({ updatedAt: '2026-12-31T05:15:12Z' }), '');
});
