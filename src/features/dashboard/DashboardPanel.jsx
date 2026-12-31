import { useMemo } from 'react';
import { formatBytes, formatRate } from '../../dashboardShared';
import { formatConnectionCount } from '../common/formatConnectionCount';
import { usePageActive, usePageInterval } from '../common/pageActive';
import { PanelHeader } from '../common/panelPrimitives';
import { DnsCacheCard } from './DnsCacheCard';
import { OutboundMixCard } from './OutboundMixCard';
import { ProtocolSplitCard } from './ProtocolSplitCard';
import { RuntimeCards } from './RuntimeCards';
import { SessionHealthCard } from './SessionHealthCard';
import { StreamPill } from './StreamPill';
import { TopSourcesCard } from './TopSourcesCard';
import { TrafficTempoCard } from './TrafficTempoCard';
import { summarizeTraffic } from './dashboardMetrics';
import { useRuntimeStatus } from './useRuntimeStatus';

const DNS_CACHE_REFRESH_MS = 5000;

function MetricCard({ label, shortLabel, value, valueTitle, meta, metaTitle, ratio, spark, tone }) {
  return (
    <div className="metric-card">
      <span className="metric-label">
        <span className="metric-full">{label}</span>
        <span className="metric-short">{shortLabel}</span>
      </span>
      <strong className="metric-value" title={valueTitle}>{value}</strong>
      <span className="metric-meta" title={metaTitle}>{meta}</span>
      <div className="meter-bar">
        <span style={{ transform: `scaleX(${ratio})` }} />
      </div>
      {tone ? (
        <svg className={`sparkline ${tone}`} viewBox="0 0 140 40" aria-hidden="true">
          <path d={spark} />
        </svg>
      ) : null}
    </div>
  );
}

function OverviewCard({ traffic, streamStatus, toggleStream, zh }) {
  const { speed, average, totalSessions, totalConnections, destinations } = traffic;
  const groups = formatConnectionCount(totalConnections);
  return (
    <section className="panel span-12 snapshot-panel">
      <PanelHeader
        title={zh ? '运行概览' : 'Overview'}
        actions={<StreamPill status={streamStatus} onToggle={toggleStream} />}
      />
      <div className="metric-grid">
        <MetricCard
          label="Current throughput"
          shortLabel={zh ? '吞吐量' : 'Speed'}
          value={formatRate(speed)}
          meta={`Avg ${formatRate(average)}`}
          ratio={traffic.utilization}
          spark={traffic.throughputSpark}
          tone="accent"
        />
        <MetricCard
          label="Active sessions"
          shortLabel={zh ? '活动会话' : 'Sessions'}
          value={formatConnectionCount(totalSessions)}
          valueTitle={String(totalSessions)}
          meta={`${groups} active connections`}
          metaTitle={`${totalConnections} active connections`}
          ratio={traffic.sessionRatio}
          spark={traffic.sessionsSpark}
          tone="teal"
        />
        <MetricCard
          label="Unique destinations"
          shortLabel={zh ? '目标数' : 'Destinations'}
          value={formatConnectionCount(destinations)}
          valueTitle={String(destinations)}
          meta={`${groups} connection groups · ${formatConnectionCount(totalSessions)} sessions`}
          metaTitle={`${totalConnections} connection groups · ${totalSessions} sessions`}
          ratio={traffic.destinationRatio}
        />
      </div>
      <div className="snapshot-summary">
        <span>{zh ? '平均' : 'Avg'} {formatRate(average)}</span>
        <span title={String(totalConnections)}>{groups} {zh ? '个连接组' : totalConnections === 1 ? 'group' : 'groups'}</span>
      </div>
    </section>
  );
}

export function DashboardPanel({
  apiBase,
  accessKey,
  notify,
  uiLanguage,
  connections,
  trafficSamples,
  streamStatus,
  toggleStream,
  outbounds,
  dnsCache,
  dnsCacheFlushBusy,
  fetchDnsCache,
  flushDnsCache,
  showSource
}) {
  const active = connections.connections;
  const traffic = useMemo(() => summarizeTraffic(active, trafficSamples), [active, trafficSamples]);
  const runtime = useRuntimeStatus({ apiBase, accessKey, enabled: usePageActive() });
  usePageInterval(() => fetchDnsCache(), DNS_CACHE_REFRESH_MS, true, apiBase);
  const stream = { streamStatus, toggleStream };

  return (
    <div className="dashboard-grid">
      <OverviewCard traffic={traffic} {...stream} zh={uiLanguage === 'zh'} />
      <RuntimeCards {...runtime} notify={notify} formatBytes={formatBytes} uiLanguage={uiLanguage} />
      <TrafficTempoCard traffic={traffic} samples={trafficSamples} />
      <SessionHealthCard traffic={traffic} streamStatus={streamStatus} />
      <DnsCacheCard
        apiBase={apiBase}
        uiLanguage={uiLanguage}
        cache={dnsCache}
        flushBusy={dnsCacheFlushBusy}
        onFlush={flushDnsCache}
      />
      <TopSourcesCard connections={active} {...stream} onSourceClick={showSource} />
      <OutboundMixCard outbounds={outbounds} />
      <ProtocolSplitCard connections={active} {...stream} />
    </div>
  );
}
