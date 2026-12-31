import { useMemo } from 'react';
import { CHART_COLORS, buildConicGradient } from '../../dashboardShared';
import { CardHeader } from './CardHeader';
import { countOutboundTypes } from './dashboardMetrics';

export function OutboundMixCard({ outbounds }) {
  const types = useMemo(() => countOutboundTypes(outbounds), [outbounds]);
  const arc = buildConicGradient(types, CHART_COLORS, { startDeg: 270, sweepDeg: 180 });

  return (
    <section className="panel span-5 chart-panel outbound-mix-panel">
      <CardHeader title="Outbound mix" description="Distribution of available outbound types." />
      <div className="donut-wrap">
        <div className="donut" style={{ '--donut-bg': arc }}>
          <div className="donut-center">
            <span>Total</span>
            <strong>{outbounds.length}</strong>
          </div>
        </div>
        <div className="legend">
          {types.length === 0 ? <div className="legend-empty">No outbounds loaded.</div> : types.map((item, index) => (
            <div className="legend-row" key={item.label}>
              <span className="legend-dot" style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />
              <span>{item.label}</span>
              <span className="legend-value">{Math.round((item.value / outbounds.length) * 100)}%</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
