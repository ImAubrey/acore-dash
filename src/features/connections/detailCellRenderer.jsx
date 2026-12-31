import React from 'react';
import { joinClassNames } from '../common/classNames.js';
import { CloseIcon, HistoryIcon, InfoIcon, SpliceIcon } from './actionIcons';
import { getConnectionCategory } from './connectionCategory';
import { ECH_HINT, getConnectionECH, getConnectionProtocolView, getSpliceHint } from './connectionProtocol';
import {
  AutoFoldText,
  formatRateOrSplice,
  formatClock,
  formatTime,
  getDetailDestinationLabel,
  getDetailSourceLabel,
  getDetailAcoreSrcLabel,
  getDetailJa4Info,
  getDetailJa4DbLabel,
  normalizeDomainSource,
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

/** Two values that belong together, one above the other. */
export function CellPair({ className, children: [first, second] }) {
  return (
    <span className={`cell-pair ${className}`}>
      <span>{first}</span>
      <span>{second}</span>
    </span>
  );
}

/** Upload over download. Spliced traffic stands in a block of its own with a bolt. */
export function TrafficPair({ upload, download, splice, uiLanguage }) {
  return (
    <span
      className={joinClassNames('cell-pair is-traffic', splice ? 'is-spliced' : '')}
      title={splice ? getSpliceHint(uiLanguage) : undefined}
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

export function createDetailCellRenderer({
  uiLanguage,
  toggleProtocol,
  openHistory,
  highlightConnCell,
  handleInfoDetail,
  handleCloseDetail
}) {
  return (columnKey, conn, detail, detailRate, detailKey) => {
    const disableAdaptiveFold = (conn?.details?.length || 0) >= DETAIL_AUTOFOLD_PERF_THRESHOLD;
    switch (columnKey) {
      case 'destination': {
        const host = getDetailDestinationLabel(detail);
        const port = detail.metadata?.destinationPort;
        const full = formatHostPort(host, port);
        const display = formatHostPortDisplay(host, port);
        const detailSourceBadge = getDetailDomainSourceBadge(detail);
        return (
          <span className="destination-cell">
            <HistoryButton direction="domain" value={detail.metadata?.host} uiLanguage={uiLanguage} openHistory={openHistory} />
            {detailSourceBadge ? (
              <span
                className={`domain-source-pill ${normalizeDomainSource(detail?.metadata?.domainSource)}`}
                title={`Domain source: ${detailSourceBadge}`}
              >
                {detailSourceBadge}
              </span>
            ) : null}
            <AutoFoldText
              className="destination-cell-text"
              fullText={full}
              foldedText={display}
              renderText={highlightConnCell}
              disableAdaptive={disableAdaptiveFold}
              forceFold={disableAdaptiveFold}
            />
          </span>
        );
      }
      case 'source': {
        const host = getDetailSourceLabel(detail);
        const port = detail.metadata?.sourcePort;
        const full = formatHostPort(host, port);
        const display = formatHostPortDisplay(host, port);
        return (
          <span className="connection-source-cell">
            <HistoryButton direction="sourceIp" value={detail.metadata?.sourceIP} uiLanguage={uiLanguage} openHistory={openHistory} />
            <AutoFoldText
              fullText={full}
              foldedText={display}
              renderText={highlightConnCell}
              disableAdaptive={disableAdaptiveFold}
              forceFold={disableAdaptiveFold}
            />
          </span>
        );
      }
      case 'acoreSrc': {
        const host = getDetailAcoreSrcLabel(detail);
        const port = detail.metadata?.acoreSrcPort;
        const full = formatHostPort(host, port);
        const display = formatHostPortDisplay(host, port);
        return (
          <AutoFoldText
            fullText={full}
            foldedText={display}
            renderText={highlightConnCell}
            disableAdaptive={disableAdaptiveFold}
            forceFold={disableAdaptiveFold}
          />
        );
      }
      case 'user':
        return (
          <CellPair className="is-named">
            {highlightConnCell(detail.metadata?.user || '-')}
            {highlightConnCell(detail.metadata?.inboundTag || '-')}
          </CellPair>
        );
      case 'inboundName':
        return highlightConnCell(detail.metadata?.inboundName || '-');
      case 'outbound':
        return (
          <CellPair className="is-named">
            {highlightConnCell(detail.metadata?.outboundTag || '-')}
            {highlightConnCell(detail.rulePayload || detail.rule || conn?.rulePayload || conn?.rule || '-')}
          </CellPair>
        );
      case 'protocol': {
        const { label } = getConnectionProtocolView(detail.metadata);
        return (
          <span className="protocol-cell" title={getConnectionECH(detail.metadata) ? ECH_HINT : undefined}>
            <span>{toggleProtocol ? label.split(' · ').map((part, index) => (
              <React.Fragment key={index}>
                {index > 0 && ' · '}
                <button type="button" className="protocol-filter"
                  title={uiLanguage === 'zh' ? '点击筛选，再次点击排除' : 'Click to filter, click again to exclude'}
                  onClick={() => toggleProtocol(part)}>{highlightConnCell(part)}</button>
              </React.Fragment>
            )) : highlightConnCell(label)}</span>
          </span>
        );
      }
      case 'category': {
        const category = getConnectionCategory(detail);
        return (
          <span className={`connection-category-cell ${category.status}`} title={category.title}>
            {category.status === 'classified'
              ? category.categories.map((name) => (
                <span key={name} className="connection-category-item">{highlightConnCell(name)}</span>
              ))
              : highlightConnCell(category.label)}
          </span>
        );
      }
      case 'firewallFlow':
        return highlightConnCell(detail.metadata?.firewallFlow || '-');
      case 'ja4': {
        const ja4Info = getDetailJa4Info(detail);
        const label = getDetailJa4DbLabel(detail, '-');
        const titleParts = [];
        if (ja4Info?.dbLabel) titleParts.push(`Label: ${ja4Info.dbLabel}`);
        if (ja4Info?.dbTag) titleParts.push(`Tag: ${ja4Info.dbTag}`);
        if (ja4Info?.dbFile) titleParts.push(`Database: ${ja4Info.dbFile}`);
        if (ja4Info?.fingerprint) titleParts.push(`JA4: ${ja4Info.fingerprint}`);
        return (
          <span title={titleParts.length ? titleParts.join('\n') : undefined}>
            {highlightConnCell(label)}
          </span>
        );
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
