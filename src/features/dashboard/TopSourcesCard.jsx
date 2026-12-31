import { useMemo } from 'react';
import { CHART_COLORS } from '../../dashboardShared';
import { formatConnectionCount } from '../common/formatConnectionCount';
import { ScrollArea } from '../common/ScrollArea';
import { CardHeader } from './CardHeader';
import { StreamPill } from './StreamPill';
import { countTopSources } from './dashboardMetrics';
import { useSortOrder } from './useSortOrder';

// Shorter lists are filled up, so that the card keeps its height.
const VISIBLE_ROWS = 8;

export function TopSourcesCard({ connections, streamStatus, toggleStream, onSourceClick }) {
  const sources = useMemo(() => countTopSources(connections), [connections]);
  const { sorted, toggle, total } = useSortOrder(sources);

  return (
    <section className="panel span-7 chart-panel top-destinations-panel">
      <CardHeader title="Top sources" description="Most active client sources by connection count.">
        <StreamPill status={streamStatus} onToggle={toggleStream} />
        {toggle}
        <span className="meta-pill" title={`Total ${total}`}>Total {formatConnectionCount(total)}</span>
      </CardHeader>
      {sources.length === 0 ? (
        <div className="chart-empty">No source traffic yet.</div>
      ) : (
        <div className="split-list-frame top-sources-frame">
          <ScrollArea className="split-list-scroll" contentClassName="top-sources-list" ariaLabel="Top sources list">
            {sorted.map(({ label, query, value, percent }, index) => {
              const color = CHART_COLORS[index % CHART_COLORS.length];
              return (
                <div className="top-source-row" key={label}>
                  <div className="split-track top-source-track">
                    <span
                      className="split-fill top-source-fill"
                      style={{ transform: `scaleX(${percent / 100})`, background: color }}
                    />
                    <div className="top-source-track-content">
                      <button
                        type="button"
                        className="bar-label bar-label-source bar-source-link top-source-inline-label"
                        title={query ? `Filter connections by source: ${query}` : 'No user available for filtering'}
                        onClick={() => onSourceClick(query)}
                        disabled={!query}
                      >
                        <span className="source-dot" style={{ background: color }} />
                        <span className="top-source-label-text">{label}</span>
                      </button>
                      <span className="bar-value top-source-inline-value" title={`${value} connections`}>
                        {Math.round(percent)}% ({formatConnectionCount(value)})
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            {Array.from({ length: Math.max(0, VISIBLE_ROWS - sorted.length) }, (_, index) => (
              <div className="top-source-row top-source-row-placeholder" key={index} aria-hidden="true">
                <div className="split-track top-source-track">
                  <div className="top-source-track-content">
                    <span className="bar-label bar-label-source top-source-inline-label">
                      <span className="source-dot" />
                      &nbsp;
                    </span>
                    <span className="bar-value top-source-inline-value">&nbsp;</span>
                  </div>
                </div>
              </div>
            ))}
          </ScrollArea>
        </div>
      )}
    </section>
  );
}
