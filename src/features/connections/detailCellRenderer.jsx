import React from 'react';
import { joinClassNames } from '../common/classNames.js';
import { CloseIcon, HistoryIcon, InfoIcon, SpliceIcon } from './actionIcons';
import { getConnectionCategory } from './connectionCategory';
import { getFlowValue, toFieldTerm } from './connectionFields';
import { getDetailJa4Info } from './connectionJa4';
import { ECH_HINT, SPLICE_LABEL, getConnectionECH, getConnectionProtocolView, getSpliceHint } from './connectionProtocol';
import {
  AutoFoldText,
  formatRateOrSplice,
  formatClock,
  formatTime,
  getDetailDomainSourceBadge,
  getDetailLastSeen,
  formatHostPort,
  formatHostPortDisplay,
  isSpliceType
} from '../../dashboardShared';

const DETAIL_AUTOFOLD_PERF_THRESHOLD = 80;

export function DetailActionButtons({
  onInfo,
  onClose,
  closeDisabled = false,
  infoTitle = 'Info',
  closeTitle = 'Close this connection',
  infoAriaLabel = 'Info',
  closeAriaLabel = 'Close this connection'
}) {
  return (
    <span className="detail-actions">
      <button
        type="button"
        className="action-icon-button"
        onClick={onInfo}
        title={infoTitle}
        aria-label={infoAriaLabel}
      >
        <InfoIcon />
      </button>
      <button
        type="button"
        className="action-icon-button action-icon-danger"
        onClick={onClose}
        disabled={closeDisabled}
        title={closeDisabled ? closeTitle : 'Close this connection'}
        aria-label={closeAriaLabel}
      >
        <CloseIcon />
      </button>
    </span>
  );
}

/** Names that belong together, one above the other. */
function CellLines({ children }) {
  return (
    <span className="cell-lines is-named">
      {children.map((line, index) => <span key={index}>{line}</span>)}
    </span>
  );
}

/** Upload over download. Spliced traffic stands in a block of its own with a bolt. */
export function TrafficPair({ upload, download, splice, uiLanguage }) {
  return (
    <span
      className={joinClassNames('cell-lines is-traffic', splice ? 'is-spliced cell-filter' : '')}
      title={splice ? getSpliceHint(uiLanguage) : undefined}
      {...(splice ? { role: 'button', tabIndex: 0, 'data-filter': SPLICE_LABEL } : {})}
    >
      <span><span aria-label="Upload">↑</span> {upload}</span>
      <span><span aria-label="Download">↓</span> {download}</span>
      {splice ? <SpliceIcon /> : null}
    </span>
  );
}

function HistoryButton({ direction, value, uiLanguage, openHistory }) {
  if (!openHistory || !value) return null;
  const label = uiLanguage === 'zh'
    ? `查看 ${value} 的访问历史`
    : `View access history for ${value}`;
  return (
    <button
      type="button"
      className="action-icon-button connection-history-button"
      title={label}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        openHistory(direction, value);
      }}
    >
      <HistoryIcon />
    </button>
  );
}

/** Follows the clicks and the keys on the values of `createDetailCellRenderer`. */
export const createFilterEvents = (toggleFilter) => {
  const follow = (event) => {
    const term = event.target.closest('[data-filter]')?.dataset.filter;
    if (term) toggleFilter(term);
    return Boolean(term);
  };
  return {
    // Text that was just selected is to be copied.
    onClick: (event) => {
      if (window.getSelection()?.isCollapsed !== false) follow(event);
    },
    onKeyDown: (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && follow(event)) event.preventDefault();
    }
  };
};

/**
 * The cells of a flow. What can be filtered by carries its condition in
 * `data-filter`, for one handler around the table (`createFilterEvents`):
 * there are far too many cells for a handler each. `searchTerms` are the
 * conditions in use, in lower case.
 */
export function createDetailCellRenderer({
  uiLanguage,
  searchTerms = [],
  openHistory,
  highlightConnCell,
  handleInfoDetail,
  handleCloseDetail
}) {
  const filterHint = uiLanguage === 'zh' ? '点击筛选，再次点击排除' : 'Click to filter, click again to exclude';
  const applied = new Set(searchTerms);

  /** `title` is false where the cell itself has more to tell. */
  const filterable = (term, content, { title = true, className } = {}) => (
    <span
      key={term}
      role="button"
      tabIndex={0}
      className={joinClassNames('cell-filter', className)}
      data-filter={term}
      title={title ? `${term}\n${filterHint}` : undefined}
    >
      {content}
    </span>
  );

  /** One value of a field; `shown` is what the cell writes for it. */
  const fieldValue = (name, value, { shown = value, ...options } = {}) => {
    const term = toFieldTerm(name, value);
    const content = applied.has(term.toLowerCase())
      ? <mark className="search-hit">{shown}</mark>
      : highlightConnCell(shown);
    return filterable(term, content, options);
  };
  const flowValue = (name, detail, options) => fieldValue(name, getFlowValue(name, detail), options);

  /** An address with its port, folded where it is too long, each to filter by. */
  const endpoint = (hostField, portField, detail, { compact, className }) => {
    const host = getFlowValue(hostField, detail);
    const port = getFlowValue(portField, detail);
    const tail = port ? `:${port}` : '';
    return (
      <AutoFoldText
        className={className}
        fullText={formatHostPort(host, port)}
        foldedText={formatHostPortDisplay(host, port)}
        renderText={(address) => (
          <>
            {fieldValue(hostField, host, { shown: address.slice(0, address.length - tail.length) })}
            {port ? <>:{fieldValue(portField, port)}</> : null}
          </>
        )}
        disableAdaptive={compact}
        forceFold={compact}
      />
    );
  };

  return (columnKey, conn, detail, detailRate, detailKey) => {
    const compact = (conn?.details?.length || 0) >= DETAIL_AUTOFOLD_PERF_THRESHOLD;
    switch (columnKey) {
      case 'destination': {
        const badge = getDetailDomainSourceBadge(detail);
        return (
          <span className="destination-cell">
            <HistoryButton direction="domain" value={detail.metadata?.host} uiLanguage={uiLanguage} openHistory={openHistory} />
            {badge ? flowValue('domain-source', detail, {
              shown: badge,
              className: `domain-source-pill ${getFlowValue('domain-source', detail)}`
            }) : null}
            {endpoint('host', 'port', detail, { compact, className: 'destination-cell-text' })}
          </span>
        );
      }
      case 'source':
        return (
          <span className="connection-source-cell">
            <HistoryButton direction="sourceIp" value={detail.metadata?.sourceIP} uiLanguage={uiLanguage} openHistory={openHistory} />
            {endpoint('source', 'source-port', detail, { compact })}
          </span>
        );
      case 'acoreSrc':
        return endpoint('acore-src', 'acore-src-port', detail, { compact });
      case 'user':
        return (
          <CellLines>
            {flowValue('user', detail)}
            {flowValue('inbound', detail)}
            {flowValue('inbound-type', detail)}
          </CellLines>
        );
      case 'outbound': {
        // A rule that only the group names is no value of this flow.
        const groupRule = !detail.rulePayload && !detail.rule && (conn?.rulePayload || conn?.rule);
        return (
          <CellLines>
            {flowValue('outbound', detail)}
            {groupRule ? highlightConnCell(groupRule) : flowValue('rule', detail)}
          </CellLines>
        );
      }
      case 'protocol': {
        const ech = getConnectionECH(detail.metadata);
        return (
          <span className="protocol-cell" title={ech ? ECH_HINT : undefined}>
            <span>
              {getConnectionProtocolView(detail.metadata).label.split(' · ').map((part, index) => (
                <React.Fragment key={index}>
                  {index > 0 && ' · '}
                  {filterable(part, highlightConnCell(part), { title: !ech })}
                </React.Fragment>
              ))}
            </span>
          </span>
        );
      }
      case 'category': {
        const { status, categories, label, title } = getConnectionCategory(detail);
        return (
          <span className={`connection-category-cell ${status}`} title={title}>
            {(status === 'classified' ? categories : [label]).map((name) => fieldValue('category', name, {
              title: false,
              className: 'connection-category-item'
            }))}
          </span>
        );
      }
      case 'firewallFlow':
        return flowValue('firewall-flow', detail);
      case 'ja4': {
        const info = getDetailJa4Info(detail);
        const title = [
          info?.dbLabel && `Label: ${info.dbLabel}`,
          info?.dbTag && `Tag: ${info.dbTag}`,
          info?.dbFile && `Database: ${info.dbFile}`,
          info?.fingerprint && `JA4: ${info.fingerprint}`
        ].filter(Boolean).join('\n');
        return <span title={title || undefined}>{flowValue('ja4', detail, { title: !title })}</span>;
      }
      case 'upload': {
        const splice = isSpliceType(detail?.metadata?.type);
        const show = (rate) => highlightConnCell(formatRateOrSplice(rate || 0, splice, detailRate?.resolved));
        return (
          <TrafficPair
            upload={show(detailRate?.upload)}
            download={show(detailRate?.download)}
            splice={splice}
            uiLanguage={uiLanguage}
          />
        );
      }
      case 'lastSeen':
        return (
          <span title={formatTime(getDetailLastSeen(detail))}>
            {highlightConnCell(formatClock(getDetailLastSeen(detail)))}
          </span>
        );
      case 'close':
        return (
          <DetailActionButtons
            onInfo={(event) => handleInfoDetail(event, conn, detail, detailRate, detailKey)}
            onClose={(event) => handleCloseDetail(event, detail)}
            closeDisabled={!detail?.id}
            closeTitle="No connection to close"
          />
        );
      default:
        return '-';
    }
  };
}
