import assert from 'node:assert/strict';
import test from 'node:test';
import { readFieldTerm, toFieldTerm } from './connectionFields.js';
import {
  filterConnectionGroups,
  getConnectionSearchTerms,
  matchesConnectionSearch,
  toggleConnectionTerm,
  serializeConnectionSearchValue,
  splitConnectionSearchValue
} from './connectionSearch.js';

test('turns every completed space-separated condition into a removable token', () => {
  assert.deepEqual(splitConnectionSearchValue('tcp 443 '), {
    tokens: ['tcp', '443'],
    draft: ''
  });
  assert.deepEqual(splitConnectionSearchValue('tcp 443'), {
    tokens: ['tcp'],
    draft: '443'
  });
  assert.equal(serializeConnectionSearchValue(['tcp'], ''), 'tcp ');
  assert.equal(serializeConnectionSearchValue(['tcp'], '443'), 'tcp 443');
});

test('matches connection conditions with AND semantics across the full search text', () => {
  const terms = getConnectionSearchTerms('TCP   443');

  assert.deepEqual(terms, ['tcp', '443']);
  assert.equal(matchesConnectionSearch('39.110.230.51 TCP outbound port 443', terms), true);
  assert.equal(matchesConnectionSearch('39.110.230.51 UDP outbound port 443', terms), false);
  assert.equal(matchesConnectionSearch('TCP outbound port 80', terms), false);
});

test('filters an id condition by the exact identifier instead of matching it anywhere in the row', () => {
  const connection = { id: 'group', details: [{ id: '42' }, { id: '142' }] };
  assert.equal(matchesConnectionSearch('tcp', 'id:42 tcp', connection), true);
  assert.equal(matchesConnectionSearch('tcp', 'id:42 udp', connection), false);
  assert.equal(matchesConnectionSearch('42 142 tcp', 'id:42', connection.details[1]), false);
  assert.equal(matchesConnectionSearch('42 142 tcp', 'id:42', connection.details[0]), true);
  assert.equal(matchesConnectionSearch('', 'ID:ABC-012', { uuid: 'ABC-012', id: '42' }), true);
  assert.equal(matchesConnectionSearch('', 'id:9007199254740993', { flowId: '9007199254740993', id: '42' }), true);
  assert.equal(matchesConnectionSearch('', 'id:42', { flowId: '9007199254740993', id: '42' }), true);
});

test('second click inverts a whole protocol label and keeps the draft and other terms', () => {
  for (const label of ['no payload', 'partial header', 'waiting for data', 'unknown', 'ECH? (legacy)']) {
    const first = toggleConnectionTerm('443 exa', label);
    assert.deepEqual(splitConnectionSearchValue(first, true), { tokens: ['443', label], draft: 'exa' });
    const second = toggleConnectionTerm(first, label);
    assert.deepEqual(getConnectionSearchTerms(second), ['443', '!' + label.toLowerCase(), 'exa']);
    assert.equal(toggleConnectionTerm(second, label), first);
    assert.equal(matchesConnectionSearch('tcp 443 example ' + label, second), false);
    assert.equal(matchesConnectionSearch('tcp 443 example tls', second), true);
  }
  assert.equal(toggleConnectionTerm('TCP NO PAYLOAD', 'no payload'), 'TCP !NO PAYLOAD ');
  assert.equal(matchesConnectionSearch('tcp', 'tcp !id:42', { id: '142' }), true);
  assert.equal(matchesConnectionSearch('tcp', 'tcp !id:42', { flowId: '42' }), false);
});

const flow = (id, metadata, rule) => ({ id, rule, metadata });
const toText = ({ metadata }) => Object.values(metadata || {}).join(' ');

test('a condition on a field takes its whole value, as the details show it', () => {
  const nat = flow('1', {
    host: 'example.org', destinationPort: 443, sourceIP: 'fd00::1', user: 'nat@home', inboundTag: 'l_idc-in', outboundTag: 'US'
  }, 'my rule');
  const other = flow('2', { destinationIP: '192.0.2.1', destinationPort: 44300, inboundTag: 'l_idc-in2', domainSource: 'sniffer' });
  const hits = (query) => [nat, other].filter((item) => matchesConnectionSearch(toText(item), query, item)).map(({ id }) => id);

  assert.deepEqual(hits('443'), ['1', '2'], 'a plain word is looked for in all of the text');
  assert.deepEqual(hits('port:443'), ['1']);
  assert.deepEqual(hits('inbound:l_idc-in'), ['1']);
  assert.deepEqual(hits('!inbound:l_idc-in'), ['2']);
  assert.deepEqual(hits('HOST:Example.org user:nat@home outbound:us'), ['1']);
  assert.deepEqual(hits('host:192.0.2.1'), ['2']);
  assert.deepEqual(hits('source:fd00::1'), ['1']);
  assert.deepEqual(hits('domain-source:sniff'), ['2']);
  assert.deepEqual(hits('user:-'), ['2'], 'a dash asks for flows without the value');
  assert.deepEqual(hits('rule:"my rule"'), ['1']);
  assert.deepEqual(hits('rule:my'), []);
});

test('only the known names make a condition on a field', () => {
  assert.deepEqual(readFieldTerm('acore-src:10.0.0.1'), { name: 'acore-src', value: '10.0.0.1' });
  for (const word of ['ip:us', 'id:42', 'host:', 'example.org:443', 'constructor:x', ':443', 'host']) {
    assert.equal(readFieldTerm(word), null, word);
  }
});

test('a value with spaces stays one condition through every click', () => {
  const term = toFieldTerm('rule', 'my  "own" rule');
  assert.equal(term, 'rule:"my own rule"');
  const first = toggleConnectionTerm('443 ', term);
  assert.deepEqual(splitConnectionSearchValue(first, true), { tokens: ['443', term], draft: '' });
  const second = toggleConnectionTerm(first, term);
  assert.deepEqual(getConnectionSearchTerms(second), ['443', `!${term}`]);
  assert.equal(toggleConnectionTerm(second, term), first);
  const item = flow('1', { destinationPort: 443 }, 'my "own" rule');
  assert.equal(matchesConnectionSearch('443', first, item), true);
  assert.equal(matchesConnectionSearch('443', second, item), false);
});

test('conditions on fields hold for one flow of a group, not for the group as a whole', () => {
  const web = flow('1', { host: 'a.example', destinationPort: 443 });
  const dns = flow('2', { host: 'b.example', destinationPort: 53 });
  const group = { id: 'g', connectionCount: 2, details: [web, dns] };
  const filter = (query) => filterConnectionGroups([group], getConnectionSearchTerms(query), toText);

  assert.deepEqual(filter('port:443'), [{ ...group, details: [web], connectionCount: 1 }]);
  assert.deepEqual(filter('!port:443'), [{ ...group, details: [dns], connectionCount: 1 }]);
  assert.deepEqual(filter('port:443 host:b.example'), []);
  assert.equal(filter('!user:me')[0], group);
});

test('counts the conditions that do not fit on a single-line search track', async () => {
  const { countOverflowingTokens } = await import('./connectionSearch.js');
  assert.equal(countOverflowingTokens([], 300, 4), 0);
  assert.equal(countOverflowingTokens([80, 80], 300, 4), 0, 'two chips and the input fit');
  assert.equal(countOverflowingTokens([100, 100, 100], 300, 4), 1, 'the third chip is cut off');
  assert.equal(countOverflowingTokens([100, 100, 100, 100, 100], 250, 4), 3);
  assert.equal(countOverflowingTokens([120, 120], 300, 4), 1, 'chips fit but leave no room to type');
  assert.equal(countOverflowingTokens([100], 0, 4), 0, 'an unmeasured track reports nothing');
});
