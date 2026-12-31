import { useMemo } from 'react';
import { CHART_COLORS } from '../../dashboardShared';
import { formatConnectionCount } from '../common/formatConnectionCount';
import { ScrollArea } from '../common/ScrollArea';
import { CardHeader } from './CardHeader';
import { StreamPill } from './StreamPill';
import { countProtocols } from './dashboardMetrics';
import { useSortOrder } from './useSortOrder';

// Shorter lists are filled up, so that the card keeps its height.
const VISIBLE_ROWS = 10;

export function ProtocolSplitCard({ connections, streamStatus, toggleStream }) {
  const protocols = useMemo(() => countProtocols(connections), [connections]);
  const { sorted, toggle, total } = useSortOrder(protocols);

  return (
    <section className="panel span-12 chart-panel protocol-split-panel">
      <CardHeader title="Protocol split" description="Connections by network or transport type.">
        <StreamPill status={streamStatus} onToggle={toggleStream} />
        {toggle}
        <span className="meta-pill" title={`Total ${total}`}>Total {formatConnectionCount(total)}</span>
      </CardHeader>
      <div className="split-list-frame">
        {protocols.length === 0 && <div className="split-empty-inline">No protocol detail yet.</div>}
        <ScrollArea className="split-list-scroll" contentClassName="split-list" ariaLabel="Protocol split list">
          {sorted.map((item, index) => (
            <div className="split-row" key={item.label}>
              <span className="split-label">{item.label}</span>
              <div className="split-track">
                <span
                  className="split-fill"
                  style={{
                    transform: `scaleX(${item.percent / 100})`,
                    background: CHART_COLORS[index % CHART_COLORS.length]
                  }}
                />
              </div>
              <span className="split-value" title={String(item.value)}>{formatConnectionCount(item.value)}</span>
            </div>
          ))}
          {Array.from({ length: Math.max(0, VISIBLE_ROWS - sorted.length) }, (_, index) => (
            <div className="split-row split-row-placeholder" key={index} aria-hidden="true">
              <span className="split-label">&nbsp;</span>
              <div className="split-track" />
              <span className="split-value">&nbsp;</span>
            </div>
          ))}
        </ScrollArea>
      </div>
    </section>
  );
}
