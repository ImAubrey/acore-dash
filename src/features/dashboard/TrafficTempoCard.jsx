import { useLayoutEffect, useMemo, useRef } from 'react';
import { formatRate } from '../../dashboardShared';
import { CardHeader } from './CardHeader';
import { buildTrafficChart } from './dashboardMetrics';

const CLIP_ID = 'traffic-clip';

// Slides the lines in when a sample was added to the ones already drawn.
// Coming back to the page shows the current picture without any motion.
function useChartMotion(samples, chart) {
  const motionRef = useRef(null);
  const drawnRef = useRef(null);
  useLayoutEffect(() => {
    const isNext = samples.length > 2 && samples[samples.length - 2] === drawnRef.current;
    drawnRef.current = samples[samples.length - 1];
    if (!isNext || !chart.shift || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const animation = motionRef.current?.animate(
      [{ transform: `translateX(${chart.shift}px)` }, { transform: 'translateX(0)' }],
      { duration: chart.durationMs, easing: 'linear' }
    );
    return () => animation?.cancel();
  }, [samples, chart]);
  return motionRef;
}

function TrafficChart({ samples }) {
  const chart = useMemo(() => buildTrafficChart(samples), [samples]);
  const motionRef = useChartMotion(samples, chart);
  return (
    <svg
      className="traffic-chart"
      viewBox={`0 0 ${chart.width} ${chart.height}`}
      role="img"
      aria-label="Throughput chart"
    >
      <defs>
        <linearGradient id="uploadGradient" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#ff6b4a" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#ff6b4a" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id="downloadGradient" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#2f9aa0" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#2f9aa0" stopOpacity="0.02" />
        </linearGradient>
        <clipPath id={CLIP_ID} clipPathUnits="userSpaceOnUse">
          <rect
            x={chart.left}
            y={chart.paddingY}
            width={chart.right - chart.left}
            height={chart.height - chart.paddingY * 2}
          />
        </clipPath>
      </defs>
      <g className="chart-grid">
        {chart.ticks.map((tick) => (
          <line key={tick.y} x1={chart.left} y1={tick.y} x2={chart.right} y2={tick.y} />
        ))}
      </g>
      <g className="chart-axis">
        {chart.ticks.map((tick) => (
          <text key={tick.y} x={chart.left - 8} y={tick.y}>{formatRate(tick.value)}</text>
        ))}
      </g>
      <g clipPath={`url(#${CLIP_ID})`}>
        <g ref={motionRef}>
          <path d={chart.downloadArea} fill="url(#downloadGradient)" />
          <path d={chart.uploadArea} fill="url(#uploadGradient)" />
          <path d={chart.downloadLine} className="line download" />
          <path d={chart.uploadLine} className="line upload" />
        </g>
      </g>
    </svg>
  );
}

const ratePill = (label, value) => (
  <span className="meta-pill">
    <span>{label}</span>
    <span className="meta-pill-value">{formatRate(value)}</span>
  </span>
);

const legendItem = (tone, label, value) => (
  <div className="legend-item">
    <span className={`swatch ${tone}`} />
    <span className="legend-label">{label}</span>
    <span className="legend-value-fixed">{value}</span>
  </div>
);

export function TrafficTempoCard({ traffic, samples }) {
  const latest = samples[samples.length - 1];
  return (
    <section className="panel span-7 chart-panel traffic-tempo-panel">
      <CardHeader title="Traffic tempo" description="Live throughput per second, upload vs download.">
        {ratePill('Now', traffic.speed)}
        {ratePill('Avg', traffic.average)}
      </CardHeader>
      <div className="chart-wrap">
        {samples.length < 2
          ? <div className="chart-empty">Waiting for live samples...</div>
          : <TrafficChart samples={samples} />}
      </div>
      <div className="chart-legend">
        {legendItem('upload', 'Upload', formatRate(latest?.up || 0))}
        {legendItem('download', 'Download', formatRate(latest?.down || 0))}
        {legendItem('neutral', 'Samples', Math.max(samples.length - 1, 0))}
      </div>
    </section>
  );
}
