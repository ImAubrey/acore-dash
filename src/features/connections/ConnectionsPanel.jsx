import React, { useMemo, useState } from 'react';
import {
  AutoFoldText,
  CONNECTION_ACTIVITY_SCALE,
  DETAIL_ACTIVITY_SCALE,
  DETAIL_COLUMNS,
  TRAFFIC_DIRECTION_HINTS,
  ZEBRA_DETAIL_BACKGROUNDS,
  ZEBRA_ROW_BACKGROUNDS,
  formatBytes,
  formatHostDisplay,
  formatRateOrSplice,
  formatTime,
  getConnectionDestination,
  getConnectionDomainSourceBadge,
  getConnectionRateKey,
  getConnectionRule,
  getConnectionSource,
  getDetailKey,
  getDomainSourceBadgeLabel,
  getGroupCloseIds,
  getInlineRatePair,
  getRateActivity,
  getResolvedRatePair,
  highlightSearchText,
  isSpliceType,
  normalizeConnectionIds,
  normalizeDomainSource,
  toSearchText
} from '../../dashboardShared';
import { joinClassNames } from '../common/classNames.js';
import { ViewToggle } from '../common/editorParts';
import { formatConnectionCount } from '../common/formatConnectionCount';
import { usePageInterval } from '../common/pageActive';
import { PanelHeader } from '../common/panelPrimitives';
import { ScrollArea } from '../common/ScrollArea';
import { getVisibleTriggerBuckets } from '../rules/dynamicRules';
import { CloseIcon, InfoIcon, SpliceIcon } from './actionIcons';
import { BlockedRulesView } from './BlockedRulesView';
import { readFieldTerm } from './connectionFields';
import { toggleColumn } from './connectionOrder';
import {
  getConnectionSearchTerms,
  isConnectionIdSearch,
  isExcludedTerm,
  matchesConnectionSearch,
  toggleConnectionTerm
} from './connectionSearch';
import { ConnectionSearchInput } from './ConnectionSearchInput';
import { getSpliceHint } from './connectionProtocol';
import { resolveMixedDestinationRoot } from './destinationNames';
import { TrafficPair, createDetailCellRenderer, createFilterEvents } from './detailCellRenderer';
import { indexLiveFlows } from './limitedFlows';
import { useConnectionsView, useExpandedRows } from './useConnectionsView';

// Long lists fold their text without measuring it, and are cut off at last.
const COMPACT_TEXT_THRESHOLD = 40;
const MAX_ROWS = 400;
const MAX_DETAILS_PER_GROUP = 200;

const VIEW_MODES = [
  { value: 'current', label: 'Current' },
  { value: 'source', label: 'Source' },
  { value: 'destination', label: 'Destination' }
];

const LIST_NOTES = {
  live: 'Grouped by source IP and destination host/IP. Upload: User -> Acore. Download: Acore -> User.',
  closed: 'Recently closed connections. Keeps the latest 500 entries.',
  blocked: 'Traffic currently blocked or rate limited by firewall triggers.'
};

const stopEvent = (event) => {
  event.preventDefault();
  event.stopPropagation();
};

function DetailColumnPicker({ columns, visible, onToggle }) {
  return (
    <div className="detail-categories">
      <span className="detail-categories-label">Columns</span>
      <div className="detail-categories-list">
        {columns.map(({ key, label, hint }) => {
          const shown = visible.has(key);
          return (
            <button
              key={key}
              type="button"
              className={`detail-category ${shown ? 'active' : 'inactive'}`}
              onClick={() => onToggle(key)}
              title={`${shown ? 'Hide' : 'Show'} ${label}${hint ? ` (${hint})` : ''}`}
              aria-pressed={shown}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SortHeader({ label, name, hint, sort, onSort }) {
  const active = sort.key === name;
  const title = `Sort by ${label}${hint ? ` (${hint})` : ''}`;
  return (
    <button
      type="button"
      className={`sort-header ${active ? 'active' : ''}`}
      onClick={() => onSort(name)}
      title={title}
      aria-label={title}
    >
      <span>{label}</span>
      <span className="sort-indicator" aria-hidden="true">{!active ? '↕' : sort.dir === 'asc' ? '▲' : '▼'}</span>
    </button>
  );
}

function ConnectionDetails({
  conn,
  details,
  columns,
  gridStyle,
  closed,
  detailRates,
  renderCell,
  filterEvents,
  onToggleColumn
}) {
  const all = conn.details || [];
  return (
    <ScrollArea
      className="detail-wrap"
      axis="horizontal"
      ariaLabel="Connection details"
      style={gridStyle}
      {...filterEvents}
    >
      <div className="detail-row header">
        {columns.map(({ key, label, hint, headerClassName = '' }) => (
          <button
            key={key}
            type="button"
            className={`detail-header-toggle ${headerClassName}`}
            onClick={() => onToggleColumn(key)}
            title={`Hide ${label}${hint ? ` (${hint})` : ''}`}
            aria-label={`Hide ${label}${hint ? ` (${hint})` : ''}`}
          >
            {label}
          </button>
        ))}
      </div>
      {details.slice(0, MAX_DETAILS_PER_GROUP).map((detail, index) => {
        const detailKey = getDetailKey(getConnectionRateKey(conn), detail, all.indexOf(detail));
        const rate = closed ? null : getResolvedRatePair(detailRates.get(detailKey), getInlineRatePair(detail));
        const style = {
          '--activity': String(closed ? 0 : getRateActivity(rate, DETAIL_ACTIVITY_SCALE)),
          '--row-bg': ZEBRA_DETAIL_BACKGROUNDS[index % ZEBRA_DETAIL_BACKGROUNDS.length]
        };
        return (
          <div className="detail-row" key={detailKey} style={style}>
            {columns.map(({ key, cellClassName = '' }) => (
              <span key={key} className={cellClassName}>{renderCell(key, conn, detail, rate, detailKey)}</span>
            ))}
          </div>
        );
      })}
      {details.length > MAX_DETAILS_PER_GROUP ? (
        <div className="detail-overflow-note">Showing first {MAX_DETAILS_PER_GROUP} details in this group.</div>
      ) : null}
    </ScrollArea>
  );
}

function ConnectionRow({
  conn,
  index,
  destination,
  closed,
  rate,
  spliceHint,
  compactText,
  expanded,
  onToggle,
  highlight,
  closeIds,
  onInfo,
  onClose
}) {
  const badge = closed
    ? getDomainSourceBadgeLabel(conn?.metadata?.domainSource)
    : getConnectionDomainSourceBadge(conn);
  const source = getConnectionSource(conn);
  const rule = getConnectionRule(conn);
  const sessions = conn.connectionCount || 1;
  const foldedText = (className, fullText, foldedVersion = fullText) => (
    <AutoFoldText
      className={className}
      fullText={fullText}
      foldedText={foldedVersion}
      renderText={highlight}
      disableAdaptive={compactText}
      forceFold={compactText}
    />
  );
  const splice = Boolean(spliceHint);
  const traffic = (direction) => (
    <span className={joinClassNames('mono traffic-cell', splice ? 'is-spliced' : '')} title={spliceHint}>
      {highlight(closed
        ? formatBytes(conn[direction] || 0)
        : formatRateOrSplice(rate[direction], splice, rate.resolved))}
      {splice && direction === 'download' ? <SpliceIcon /> : null}
    </span>
  );

  return (
    <div
      className={joinClassNames('row', closed ? '' : 'activity-row', onToggle ? 'clickable' : '', expanded ? 'expanded' : '')}
      style={{
        '--activity': String(closed ? 0 : getRateActivity(rate, CONNECTION_ACTIVITY_SCALE, sessions)),
        '--row-bg': ZEBRA_ROW_BACKGROUNDS[index % ZEBRA_ROW_BACKGROUNDS.length]
      }}
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        onToggle?.();
      }}
    >
      <span className="destination-cell">
        {badge ? (
          <span className={`domain-source-pill ${normalizeDomainSource(badge)}`} title={`Domain source: ${badge}`}>
            {badge}
          </span>
        ) : null}
        {foldedText('mono destination-cell-text', destination, formatHostDisplay(destination))}
      </span>
      {foldedText('mono', source, formatHostDisplay(source))}
      <span className="mono rule-cell" title={rule}>{highlight(rule)}</span>
      {closed ? foldedText('mono', formatTime(conn.closedAt || conn.lastSeen || conn.start || '')) : (
        <span className="mono session-cell" title={`${sessions} sessions`}>
          <span>{highlight(formatConnectionCount(sessions))}</span>
          {splice ? <SpliceIcon /> : null}
        </span>
      )}
      {traffic('upload')}
      {traffic('download')}
      <span className="row-actions">
        <button type="button" className="action-icon-button" onClick={onInfo} title="Info" aria-label="Info">
          <InfoIcon />
        </button>
        {closed ? null : (
          <button
            type="button"
            className="action-icon-button action-icon-danger"
            onClick={onClose}
            disabled={closeIds.length === 0}
            title={closeIds.length > 0 ? 'Close all connections in this group' : 'No connections to close'}
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        )}
        <span className="chevron">{expanded ? '▾' : '▸'}</span>
      </span>
    </div>
  );
}

export function ConnectionsPanel({
  uiLanguage,
  connections,
  closedConnections,
  rulesData,
  rulesStatus,
  connSearchQuery,
  setConnSearchQuery,
  connListMode,
  setConnListMode,
  connViewMode,
  setConnViewMode,
  connSortKey,
  setConnSortKey,
  connSortDir,
  setConnSortDir,
  detailColumnsVisible,
  setDetailColumnsVisible,
  streamStatus,
  toggleStream,
  closeConnections,
  openInfoModal,
  openHistory
}) {
  const zh = uiLanguage === 'zh';
  const isClosedMode = connListMode === 'closed';
  const isBlockedMode = connListMode === 'blocked';
  const query = connSearchQuery.trim().toLowerCase();
  const connectionSearchTerms = useMemo(() => getConnectionSearchTerms(query), [query]);
  // What may name a host in the search, for the name of a mixed group.
  const searchedHosts = useMemo(() => connectionSearchTerms.map((term) => {
    const field = readFieldTerm(term);
    if (!field) return term;
    return field.name === 'host' ? field.value : '';
  }).join(' '), [connectionSearchTerms]);
  // A search for one flow opens its row and shows and closes that flow only.
  const isExactFlowSearch = !isClosedMode && connectionSearchTerms.some(isConnectionIdSearch);

  const sort = { key: connSortKey, dir: connSortDir };
  const { visible, rates } = useConnectionsView({
    connections: connections.connections,
    closedConnections,
    listMode: connListMode,
    viewMode: connViewMode,
    sortKey: connSortKey,
    sortDir: connSortDir,
    searchTerms: connectionSearchTerms
  });
  const rows = useExpandedRows(`${connListMode}:${connViewMode}`);
  const compactText = visible.length >= COMPACT_TEXT_THRESHOLD;

  const changeSort = (key) => {
    if (connSortKey === key) {
      setConnSortDir(connSortDir === 'asc' ? 'desc' : 'asc');
      return;
    }
    setConnSortKey(key);
    setConnSortDir(['destination', 'source', 'rule'].includes(key) ? 'asc' : 'desc');
  };

  const toggleDetailColumn = (key) => setDetailColumnsVisible((columns) => toggleColumn(columns, key));
  const shownColumns = DETAIL_COLUMNS.filter((column) => detailColumnsVisible.has(column.key));
  const columns = shownColumns.length > 0 ? shownColumns : DETAIL_COLUMNS;
  const gridStyle = {
    '--detail-columns': columns.map((column) => column.width).join(' '),
    '--detail-count': columns.length
  };

  const highlight = useMemo(() => {
    const included = connectionSearchTerms.filter((term) => !isExcludedTerm(term) && !readFieldTerm(term));
    return (value) => highlightSearchText(value, included);
  }, [connectionSearchTerms]);

  const renderLiveCell = useMemo(() => createDetailCellRenderer({
    uiLanguage,
    searchTerms: connectionSearchTerms,
    openHistory: (direction, value) => openHistory({ direction, value }),
    highlightConnCell: highlight,
    handleInfoDetail: (event, conn, detail, rate, detailKey) => {
      stopEvent(event);
      openInfoModal(`Connection: ${conn?.id || ''} · Detail: ${detailKey || ''}`.trim(), {
        connId: conn?.id || null,
        detailKey: detailKey || null,
        detail,
        rate: rate || null
      });
    },
    handleCloseDetail: (event, detail) => {
      stopEvent(event);
      closeConnections([detail.id]);
    }
  }), [uiLanguage, connectionSearchTerms, highlight, openHistory, openInfoModal, closeConnections]);
  const filterEvents = useMemo(
    () => createFilterEvents((term) => setConnSearchQuery((current) => toggleConnectionTerm(current, term))),
    [setConnSearchQuery]
  );

  // A flow that ended shows its volume instead of a rate and cannot be closed.
  const renderClosedCell = (key, conn, detail, rate, detailKey) => (key === 'upload'
    ? (
      <TrafficPair
        upload={highlight(formatBytes(detail.upload || 0))}
        download={highlight(formatBytes(detail.download || 0))}
        splice={isSpliceType(detail?.metadata?.type)}
        uiLanguage={uiLanguage}
      />
    )
    : renderLiveCell(key, conn, key === 'close' ? { ...detail, id: null } : detail, rate, detailKey));

  const [triggerClock, setTriggerClock] = useState(() => Date.now());
  const visibleTriggers = useMemo(
    () => getVisibleTriggerBuckets(rulesData, Math.max(triggerClock, rulesData.receivedAt)),
    [rulesData, triggerClock]
  );
  usePageInterval(() => setTriggerClock(Date.now()), 1000, visibleTriggers.length > 0);
  const showsLimitedFlows = isBlockedMode
    && streamStatus !== 'paused'
    && visibleTriggers.some((trigger) => trigger.effectAction === 'speed');
  const liveFlows = useMemo(() => indexLiveFlows(showsLimitedFlows ? connections : null), [showsLimitedFlows, connections]);

  const matchingDetails = (conn) => (conn.details || []).filter(
    (detail) => matchesConnectionSearch(toSearchText(detail), connectionSearchTerms, detail)
  );
  const getCloseIds = (conn) => getGroupCloseIds(isExactFlowSearch ? { details: matchingDetails(conn) } : conn);
  const allCloseIds = isClosedMode || isBlockedMode ? [] : normalizeConnectionIds(visible.flatMap(getCloseIds));
  const [closingAll, setClosingAll] = useState(false);
  const closeAll = async () => {
    setClosingAll(true);
    await closeConnections(allCloseIds);
    setClosingAll(false);
  };

  const renderRow = (conn, index) => {
    const id = getConnectionRateKey(conn);
    const details = connectionSearchTerms.length > 0 ? matchingDetails(conn) : conn.details || [];
    const expanded = isExactFlowSearch || rows.isExpanded(id);
    const rate = getResolvedRatePair(rates.connRates.get(id), getInlineRatePair(conn));
    const destination = getConnectionDestination(conn);
    const closeIds = isClosedMode ? [] : getCloseIds(conn);
    return (
      <React.Fragment key={conn.id ? String(conn.id) : `conn-${index}`}>
        <ConnectionRow
          conn={conn}
          index={index}
          destination={connViewMode === 'current'
            ? resolveMixedDestinationRoot(conn, details, destination, searchedHosts)
            : destination}
          closed={isClosedMode}
          rate={rate}
          spliceHint={isSpliceType(conn?.metadata?.type)
            || (conn.details?.length > 0 && conn.details.every((detail) => isSpliceType(detail?.metadata?.type)))
            ? getSpliceHint(uiLanguage)
            : undefined}
          compactText={compactText}
          expanded={expanded}
          onToggle={isExactFlowSearch ? undefined : () => rows.toggle(id)}
          highlight={highlight}
          closeIds={closeIds}
          onInfo={(event) => {
            stopEvent(event);
            if (isClosedMode) openInfoModal(`Closed connection: ${conn.id || ''}`.trim(), { closedConnection: conn });
            else openInfoModal(`Connection group: ${conn.id || ''}`.trim(), { connection: conn, rate });
          }}
          onClose={(event) => {
            stopEvent(event);
            closeConnections(closeIds);
          }}
        />
        {expanded ? (
          <ConnectionDetails
            conn={conn}
            details={details}
            columns={columns}
            gridStyle={gridStyle}
            closed={isClosedMode}
            detailRates={rates.detailRates}
            renderCell={isClosedMode ? renderClosedCell : renderLiveCell}
            filterEvents={filterEvents}
            onToggleColumn={toggleDetailColumn}
          />
        ) : null}
      </React.Fragment>
    );
  };

  return (
    <section className={joinClassNames('panel connections-panel', compactText ? 'connections-panel-perf' : '')}>
      <div className="connections-sticky-head">
        <PanelHeader
          title={(
            <span className="connections-title">
              <span>Connections</span>
              <span className="view-toggle" role="group" aria-label="Connection list mode">
                <button type="button" onClick={() => setConnListMode('live')} aria-pressed={connListMode === 'live'}>
                  Live
                </button>
                <button type="button" onClick={() => setConnListMode('closed')} aria-pressed={isClosedMode}>
                  Closed
                </button>
                <button type="button" onClick={() => setConnListMode('blocked')} aria-pressed={isBlockedMode}>
                  Blocked / Limited
                  <span className="connections-tab-count">{visibleTriggers.length}</span>
                </button>
              </span>
            </span>
          )}
          actions={isBlockedMode ? null : (
            <>
              <ConnectionSearchInput
                invertible
                uiLanguage={uiLanguage}
                value={connSearchQuery}
                setValue={setConnSearchQuery}
                placeholder={zh
                  ? '空格添加条件，点击标签切换排除'
                  : 'Space adds a filter. Click a filter to exclude.'}
                ariaLabel={isClosedMode ? 'Search closed connections' : 'Search all connection fields'}
              />
              <button
                type="button"
                className={`view-pill connections-expand-action ${rows.openByDefault ? 'active' : ''}`}
                onClick={rows.toggleDefault}
                title={rows.openByDefault
                  ? 'Default expanded. Click to switch to default collapsed.'
                  : 'Default collapsed. Click to switch to default expanded.'}
                aria-pressed={rows.openByDefault}
              >
                {rows.openByDefault ? 'Collapse' : 'Expand'}
              </button>
              <ViewToggle label="Group connections by" options={VIEW_MODES} value={connViewMode} onChange={setConnViewMode} />
              <div className="connections-live-actions">
                {isClosedMode ? null : (
                  <button
                    type="button"
                    className="pill conn-close-all"
                    onClick={closeAll}
                    disabled={closingAll || allCloseIds.length === 0}
                    title="Close all visible connections"
                  >
                    {closingAll ? 'Closing...' : 'Close all'}
                  </button>
                )}
                <button
                  type="button"
                  className={`pill ${streamStatus}`}
                  onClick={toggleStream}
                  title={streamStatus === 'paused' ? 'Resume live updates' : 'Pause live updates'}
                >
                  {streamStatus}
                </button>
              </div>
            </>
          )}
        />
        <div className="connections-header-note">{LIST_NOTES[connListMode]}</div>
        {isBlockedMode ? null : (
          <DetailColumnPicker columns={DETAIL_COLUMNS} visible={detailColumnsVisible} onToggle={toggleDetailColumn} />
        )}
      </div>
      {isBlockedMode ? (
        <BlockedRulesView
          buckets={visibleTriggers}
          status={rulesStatus}
          liveFlows={liveFlows}
          detailRates={rates.detailRates}
          onOpenLiveFlow={(id) => {
            setConnSearchQuery(`id:${id} `);
            setConnListMode('live');
          }}
        />
      ) : (
        <div className="connections-table-wrap">
          <div className="connections-table">
            <div className="row header">
              <SortHeader label="Destination" name="destination" sort={sort} onSort={changeSort} />
              <SortHeader label="Source" name="source" sort={sort} onSort={changeSort} />
              <SortHeader label="Rule" name="rule" sort={sort} onSort={changeSort} />
              {isClosedMode
                ? <span>Closed</span>
                : <SortHeader label="Sessions" name="sessions" sort={sort} onSort={changeSort} />}
              <SortHeader label="Upload" name="upload" hint={TRAFFIC_DIRECTION_HINTS.upload} sort={sort} onSort={changeSort} />
              <SortHeader label="Download" name="download" hint={TRAFFIC_DIRECTION_HINTS.download} sort={sort} onSort={changeSort} />
              <span />
            </div>
            {visible.slice(0, MAX_ROWS).map(renderRow)}
            {visible.length > MAX_ROWS ? (
              <div className="connections-overflow-note">
                Showing first {MAX_ROWS} of {visible.length} connections. Refine search to narrow results.
              </div>
            ) : null}
            {visible.length === 0 ? (
              <div className="connections-closed-empty">
                {query
                  ? 'No connections match the current search.'
                  : isClosedMode
                    ? 'No closed connections yet.'
                    : connections.receivedAt ? 'No live connections.' : ''}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
