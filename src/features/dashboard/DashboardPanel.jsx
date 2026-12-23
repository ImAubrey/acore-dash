import { RuntimeCards } from './RuntimeCards';
import { formatConnectionCount } from '../common/formatConnectionCount';
import { TrafficTempoCard } from './TrafficTempoCard';
import { SessionHealthCard } from './SessionHealthCard';
import { DnsCacheCard } from './DnsCacheCard';
import { TopDestinationsCard } from './TopDestinationsCard';
import { OutboundMixCard } from './OutboundMixCard';
import { ProtocolSplitCard } from './ProtocolSplitCard';
import { PanelHeader } from '../common/panelPrimitives';

export function DashboardPanel({
  runtimeStatus,
  notify,
  uiLanguage,
  connStreamLabel,
  toggleConnStream,
  connStreamPaused,
  formatRate,
  formatBytes,
  latestSpeed,
  averageSpeed,
  utilization,
  throughputSpark,
  totalSessions,
  totalConnections,
  sessionRatio,
  sessionsSpark,
  uniqueDestinations,
  outbounds,
  destinationRatio,
  trafficSeries,
  trafficChart,
  TRAFFIC_CLIP_ID,
  trafficShiftActive,
  trafficShift,
  TRAFFIC_ANIMATION_MS,
  latestSample,
  visibleSamples,
  gaugeDegrees,
  dnsCacheStats,
  dnsUpdatedLabel,
  triggerDnsCacheFlushFromDashboard,
  dnsCacheFlushBusy,
  dnsCacheStatus,
  dnsUsageRatio,
  dnsUsagePercent,
  dnsValidPercent,
  dnsValidRatio,
  dnsExpiredPercent,
  dnsExpiredRatio,
  dnsQueryTypes,
  dnsQueryType,
  setDnsQueryType,
  dnsQueryDomain,
  setDnsQueryDomain,
  dnsQueryBusy,
  dnsQueryStatus,
  dnsQueryResult,
  runDnsQuery,
  topSources,
  onTopSourceClick,
  outboundMix,
  buildConicGradient,
  CHART_COLORS,
  outboundTotal,
  protocolTotal,
  protocolMix,
  clamp
}) {
  const zh = uiLanguage === 'zh';

  return (
    <div className="dashboard-grid">
      <section className="panel span-12 snapshot-panel" style={{ '--delay': '0.05s' }}>
        <PanelHeader
          title={zh ? '运行概览' : 'Overview'}
          actions={(
            <button
              className={`pill live-pill-fixed ${connStreamLabel}`}
              onClick={toggleConnStream}
              title={connStreamPaused ? 'Resume live updates' : 'Pause live updates'}
            >
              {connStreamLabel}
            </button>
          )}
        />
        <div className="metric-grid">
          <div className="metric-card">
            <span className="metric-label">
              <span className="metric-full">Current throughput</span>
              <span className="metric-short">{zh ? '吞吐量' : 'Speed'}</span>
            </span>
            <strong className="metric-value">{formatRate(latestSpeed)}</strong>
            <span className="metric-meta">Avg {formatRate(averageSpeed)}</span>
            <div className="meter">
              <span style={{ transform: `scaleX(${utilization})` }} />
            </div>
            <svg className="sparkline accent" viewBox="0 0 140 40" aria-hidden="true">
              <path d={throughputSpark} />
            </svg>
          </div>
          <div className="metric-card">
            <span className="metric-label">
              <span className="metric-full">Active sessions</span>
              <span className="metric-short">{zh ? '活动会话' : 'Sessions'}</span>
            </span>
            <strong className="metric-value" title={String(totalSessions)}>{formatConnectionCount(totalSessions)}</strong>
            <span className="metric-meta" title={`${totalConnections} active connections`}>{formatConnectionCount(totalConnections)} active connections</span>
            <div className="meter">
              <span style={{ transform: `scaleX(${sessionRatio})` }} />
            </div>
            <svg className="sparkline teal" viewBox="0 0 140 40" aria-hidden="true">
              <path d={sessionsSpark} />
            </svg>
          </div>
          <div className="metric-card">
            <span className="metric-label">
              <span className="metric-full">Unique destinations</span>
              <span className="metric-short">{zh ? '目标数' : 'Destinations'}</span>
            </span>
            <strong className="metric-value" title={String(uniqueDestinations)}>{formatConnectionCount(uniqueDestinations)}</strong>
            <span className="metric-meta" title={`${totalConnections} connection groups · ${totalSessions} sessions`}>{formatConnectionCount(totalConnections)} connection groups · {formatConnectionCount(totalSessions)} sessions</span>
            <div className="meter">
              <span style={{ transform: `scaleX(${destinationRatio})` }} />
            </div>
          </div>
        </div>
        <div className="snapshot-summary">
          <span>{zh ? '平均' : 'Avg'} {formatRate(averageSpeed)}</span>
          <span title={String(totalConnections)}>{formatConnectionCount(totalConnections)} {zh ? '个连接组' : totalConnections === 1 ? 'group' : 'groups'}</span>
        </div>
      </section>

      <RuntimeCards snapshot={runtimeStatus?.snapshot} refresh={runtimeStatus?.refresh} endDrain={runtimeStatus?.endDrain} notify={notify} formatBytes={formatBytes} uiLanguage={uiLanguage} />

      <TrafficTempoCard
        formatRate={formatRate}
        latestSpeed={latestSpeed}
        averageSpeed={averageSpeed}
        trafficSeries={trafficSeries}
        trafficChart={trafficChart}
        TRAFFIC_CLIP_ID={TRAFFIC_CLIP_ID}
        trafficShiftActive={trafficShiftActive}
        trafficShift={trafficShift}
        TRAFFIC_ANIMATION_MS={TRAFFIC_ANIMATION_MS}
        latestSample={latestSample}
        visibleSamples={visibleSamples}
      />

      <SessionHealthCard
        gaugeDegrees={gaugeDegrees}
        utilization={utilization}
        latestSpeed={latestSpeed}
        averageSpeed={averageSpeed}
        totalSessions={totalSessions}
        connStreamPaused={connStreamPaused}
        connStreamLabel={connStreamLabel}
        formatRate={formatRate}
      />

      <DnsCacheCard
        uiLanguage={uiLanguage}
        dnsCacheStats={dnsCacheStats}
        dnsUpdatedLabel={dnsUpdatedLabel}
        triggerDnsCacheFlushFromDashboard={triggerDnsCacheFlushFromDashboard}
        dnsCacheFlushBusy={dnsCacheFlushBusy}
        dnsCacheStatus={dnsCacheStatus}
        dnsUsageRatio={dnsUsageRatio}
        dnsUsagePercent={dnsUsagePercent}
        dnsValidPercent={dnsValidPercent}
        dnsValidRatio={dnsValidRatio}
        dnsExpiredPercent={dnsExpiredPercent}
        dnsExpiredRatio={dnsExpiredRatio}
        dnsQueryTypes={dnsQueryTypes}
        dnsQueryType={dnsQueryType}
        setDnsQueryType={setDnsQueryType}
        dnsQueryDomain={dnsQueryDomain}
        setDnsQueryDomain={setDnsQueryDomain}
        dnsQueryBusy={dnsQueryBusy}
        dnsQueryStatus={dnsQueryStatus}
        dnsQueryResult={dnsQueryResult}
        runDnsQuery={runDnsQuery}
        formatBytes={formatBytes}
      />

      <TopDestinationsCard
        topSources={topSources}
        CHART_COLORS={CHART_COLORS}
        onSourceClick={onTopSourceClick}
        connStreamLabel={connStreamLabel}
        toggleConnStream={toggleConnStream}
        connStreamPaused={connStreamPaused}
      />

      <OutboundMixCard
        outboundMix={outboundMix}
        buildConicGradient={buildConicGradient}
        CHART_COLORS={CHART_COLORS}
        outboundTotal={outboundTotal}
      />

      <ProtocolSplitCard
        protocolTotal={protocolTotal}
        protocolMix={protocolMix}
        clamp={clamp}
        CHART_COLORS={CHART_COLORS}
        connStreamLabel={connStreamLabel}
        toggleConnStream={toggleConnStream}
        connStreamPaused={connStreamPaused}
      />
    </div>
  );
}
