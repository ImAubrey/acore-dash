import { formatRate } from '../../dashboardShared';
import { formatConnectionCount } from '../common/formatConnectionCount';
import { CardHeader } from './CardHeader';

export function SessionHealthCard({ traffic, streamStatus }) {
  const { utilization, speed, average, totalSessions } = traffic;
  return (
    <section className="panel span-5 chart-panel session-health-panel">
      <CardHeader title="Session health" description="Utilization ratio and live stability indicators." />
      <div className="gauge-wrap">
        <div className="gauge-ring" style={{ '--value': `${utilization * 360}deg` }} />
        <div className="gauge-center">
          <span className="gauge-label">Utilization</span>
          <strong>{Math.round(utilization * 100)}%</strong>
          <span className="gauge-meta">{formatRate(speed)} live</span>
        </div>
      </div>
      <div className="gauge-stats">
        <div>
          <span>Average</span>
          <strong>{formatRate(average)}</strong>
        </div>
        <div>
          <span>Sessions</span>
          <strong title={String(totalSessions)}>{formatConnectionCount(totalSessions)}</strong>
        </div>
        <div>
          <span>Stream</span>
          <strong>{streamStatus === 'paused' ? 'Paused' : streamStatus}</strong>
        </div>
      </div>
    </section>
  );
}
