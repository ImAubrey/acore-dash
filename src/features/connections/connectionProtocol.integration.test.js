import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { renderToStaticMarkup } from 'react-dom/server';
import { getConnectionProtocolView } from './connectionProtocol.js';
import { matchesConnectionSearch } from './connectionSearch.js';

test('real connection cells, regrouping and search use the same protocol identity', async () => {
  const server = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)),
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom'
  });
  try {
    const { createDetailCellRenderer, createFilterEvents } = await server.ssrLoadModule('/src/features/connections/detailCellRenderer.jsx');
    const { buildConnectionsView, toSearchText, DETAIL_COLUMNS } = await server.ssrLoadModule('/src/dashboardShared.jsx');
    const renderCell = createDetailCellRenderer({ highlightConnCell: (value) => value });
    const metadata = {
      network: 'tcp', type: 'unknown', inboundName: 'dokodemo-door', inboundTag: 'transparent-in',
      sourceIP: '192.0.2.10', destinationIP: '198.51.100.20'
    };
    const detail = { id: '1', metadata };
    const known = { id: '2', metadata: { ...metadata, type: 'tls', inboundName: 'http' } };
    const connection = { id: 'group', details: [detail, known] };

    const toWords = (markup) => markup.replace(/<[^>]*>/g, '');
    const toFilters = (markup) => [...markup.matchAll(/data-filter="([^"]*)"/g)].map(([, term]) => term);

    const html = renderToStaticMarkup(renderCell('protocol', connection, detail));
    assert.equal(toWords(html), getConnectionProtocolView(metadata).label);
    assert.deepEqual(toFilters(html), getConnectionProtocolView(metadata).label.split(' · '));
    assert.doesNotMatch(html, /dokodemo-door|transparent-in/);
    const named = (flow) => renderToStaticMarkup(renderCell('user', connection, flow));
    assert.deepEqual(toFilters(named({ metadata: { ...metadata, user: 'me@example' } })), ['user:me@example', 'inbound:transparent-in', 'inbound-type:dokodemo-door']);
    assert.deepEqual(toFilters(named(detail)), ['user:-', 'inbound:transparent-in', 'inbound-type:dokodemo-door']);
    assert.match(toWords(named(detail)), /^-transparent-indokodemo-door$/);

    // Each value is a condition that its own flow meets.
    const full = {
      id: 'full', rule: 'two words',
      metadata: {
        ...metadata, host: 'a.example', destinationPort: 443, sourceIP: '2001:db8:1:2:3:4:5:6', sourcePort: 5000, domainSource: 'sniffer',
        acoreSrcIP: '198.51.100.1', acoreSrcPort: 6000, user: 'me', outboundTag: 'US', firewallFlow: 'in', ja4DbLabel: 'chrome'
      }
    };
    const shown = Object.fromEntries(DETAIL_COLUMNS.map(({ key }) => [key, renderToStaticMarkup(renderCell(key, { details: [full] }, full))]));
    assert.match(toWords(shown.destination), /a\.example:443$/);
    assert.match(toWords(shown.source), /\[2001:db8:1:2:3:4:5:6\]:5000$/);
    assert.deepEqual(toFilters(shown.destination), ['domain-source:sniff', 'host:a.example', 'port:443']);
    assert.deepEqual([...new Set(toFilters(shown.source))], ['source:2001:db8:1:2:3:4:5:6', 'source-port:5000']);
    assert.deepEqual(toFilters(shown.acoreSrc), ['acore-src:198.51.100.1', 'acore-src-port:6000']);
    assert.deepEqual(toFilters(shown.outbound), ['outbound:US', 'rule:&quot;two words&quot;']);
    assert.deepEqual(toFilters(shown.ja4), ['ja4:chrome']);
    assert.deepEqual(toFilters(shown.firewallFlow), ['firewall-flow:in']);
    for (const key of ['lastSeen', 'close', 'upload']) assert.deepEqual(toFilters(shown[key]), [], key);
    const terms = Object.values(shown).flatMap(toFilters).map((term) => term.replaceAll('&quot;', '"'));
    assert.ok(terms.length > 14);
    for (const term of terms) assert.equal(matchesConnectionSearch(toSearchText(full), term, full), true, term);

    // The value a condition is about is marked, and the same text elsewhere is not.
    const marked = createDetailCellRenderer({ highlightConnCell: (value) => value, searchTerms: ['port:443'] });
    assert.match(renderToStaticMarkup(marked('destination', { details: [full] }, full)), /<mark class="search-hit">443<\/mark>/);
    assert.doesNotMatch(renderToStaticMarkup(marked('source', { details: [full] }, full)), /<mark/);
    const byGroup = renderToStaticMarkup(renderCell('outbound', { rule: 'group rule' }, detail));
    assert.match(byGroup, /group rule/);
    assert.deepEqual(toFilters(byGroup), ['outbound:-']);

    const asked = [];
    const { onKeyDown } = createFilterEvents((term) => asked.push(term));
    const press = (key, filter) => {
      let prevented = false;
      onKeyDown({ key, preventDefault: () => { prevented = true; }, target: { closest: () => (filter ? { dataset: { filter } } : null) } });
      return prevented;
    };
    assert.deepEqual([press('Enter', 'port:443'), press(' ', 'TLS'), press('a', 'TLS'), press('Enter')], [true, true, false, false]);
    assert.deepEqual(asked, ['port:443', 'TLS']);
    const splice = { metadata: { ...metadata, type: 'http1+splice' } };
    assert.match(toWords(renderToStaticMarkup(renderCell('protocol', connection, splice))), /TCP · HTTP · H1/);
    const traffic = (flow) => renderToStaticMarkup(renderCell('upload', connection, flow, { upload: 1024, download: 0, resolved: true }));
    assert.deepEqual(toFilters(traffic(splice)), ['splice']);
    assert.match(traffic(splice), /is-spliced.*1\.00 KB\/s.*0 B\/s.*splice-icon/);
    assert.doesNotMatch(traffic(detail), /splice/);
    assert.equal(matchesConnectionSearch(toSearchText(detail), 'tcp unknown'), true);
    assert.equal(matchesConnectionSearch(toSearchText(known), 'unknown'), false);

    for (const mode of ['source', 'destination']) {
      const [group] = buildConnectionsView([connection], mode);
      assert.equal(group.metadata.type, 'mixed');
      assert.equal(group.metadata.inboundName, 'mixed');
      assert.deepEqual(group.details, connection.details);
      const allUnknown = { ...connection, details: [detail, { ...known, metadata }] };
      assert.equal(buildConnectionsView([allUnknown], mode)[0].metadata.type, 'unknown');
      assert.equal(matchesConnectionSearch(toSearchText(group), 'unknown'), true);
    }
    const closed = { ...connection, closedAt: '2026-09-09T05:44:34Z' };
    assert.equal(renderToStaticMarkup(renderCell('protocol', closed, detail)), html);
    assert.equal(metadata.type, 'unknown');

    const withECH = { id: 'ech', metadata: { ...known.metadata, ech: 'present', tlsOuterSNI: 'outer.example' } };
    assert.ok(DETAIL_COLUMNS.every((column) => column.key !== 'tlsOuterSNI'));
    assert.equal(matchesConnectionSearch(toSearchText(withECH), 'tls ech'), true);
    assert.equal(matchesConnectionSearch(toSearchText(known), 'ech'), false);
    for (const closedAt of [undefined, '2026-09-09T10:00:00Z']) {
      const echGroup = { details: [known, withECH], closedAt };
      const protocolHtml = renderToStaticMarkup(renderCell('protocol', echGroup, withECH));
      assert.match(toWords(protocolHtml), /TLS · ECH\?/);
      assert.match(protocolHtml, /may be GREASE/);
      assert.doesNotMatch(protocolHtml, /outer\.example/);
      for (const mode of ['source', 'destination']) {
        const [mixed] = buildConnectionsView([echGroup], mode);
        assert.equal(mixed.metadata.type, 'tls');
        assert.equal(mixed.metadata.ech, 'mixed');
        assert.equal(mixed.metadata.tlsOuterSNI, 'outer.example');
        assert.equal(matchesConnectionSearch(toSearchText(mixed), 'tls ech'), true);
        assert.notEqual(mixed.metadata.host, 'outer.example');
      }
    }
  } finally {
    await server.close();
  }
});
