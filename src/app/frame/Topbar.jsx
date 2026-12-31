import { formatConnectionCount } from '../../features/common/formatConnectionCount';
import { HotReloadIconButton } from '../../features/common/panelPrimitives';
import { formatMetricsPanelOptionLabel, formatRate } from '../../dashboardShared';
import { TopbarNav } from './TopbarNav';
import { useTopbarLayout } from './topbarLayout';

// The single topbar shared by every page. Its size and responsive behaviour
// live in styles/frame.css only; pages never restyle it.

function TrafficSummary({ totalSessions, uploadRate, downloadRate }) {
  return (
    <div className="topbar-summary" title="Live connection summary">
      <div className="topbar-summary-item">
        <span>Upload</span>
        <strong>{formatRate(uploadRate || 0)}</strong>
      </div>
      <div className="topbar-summary-item">
        <span>Download</span>
        <strong>{formatRate(downloadRate || 0)}</strong>
      </div>
      <div className="topbar-summary-item">
        <span>Sessions</span>
        <strong title={String(totalSessions)}>{formatConnectionCount(totalSessions)}</strong>
      </div>
    </div>
  );
}

function SavedServerSwitch({ history, currentId, onApply }) {
  const saved = Array.isArray(history) ? history : [];
  const hasSaved = saved.length > 0;
  const selectedId = hasSaved && saved.some((item) => item?.id === currentId)
    ? currentId
    : hasSaved
      ? String(saved[0]?.id || '')
      : '';

  const handleChange = (event) => {
    const id = String(event.target.value || '').trim();
    if (!id) return;
    const entry = saved.find((item) => String(item?.id || '').trim() === id);
    if (entry) onApply(entry);
  };

  return (
    <div className="topbar-server-switch">
      <select
        value={selectedId}
        onChange={handleChange}
        disabled={!hasSaved}
        aria-label="Choose saved metrics panel"
        title={hasSaved ? 'Switch saved metrics panel' : 'No saved metrics panels'}
      >
        {!hasSaved ? <option value="">No saved metrics panels</option> : null}
        {saved.map((item) => (
          <option key={item.id} value={item.id}>
            {formatMetricsPanelOptionLabel(item)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Topbar({
  page,
  title,
  pages,
  metricsPanelHistory,
  currentMetricsPanelId,
  applySavedMetricsPanel,
  totalSessions,
  liveUploadRate,
  liveDownloadRate,
  hotReloadBusy,
  hotReloadReady,
  triggerHotReload
}) {
  const { barRef, navRef, collapsed } = useTopbarLayout();

  return (
    <header className={`topbar${collapsed ? ' is-compact' : ''}`} ref={barRef}>
      <h1 className="visually-hidden">{title}</h1>
      <TrafficSummary
        totalSessions={totalSessions}
        uploadRate={liveUploadRate}
        downloadRate={liveDownloadRate}
      />
      <TopbarNav page={page} pages={pages} collapsed={collapsed} navRef={navRef} />
      <div className="topbar-actions">
        <HotReloadIconButton
          ready={hotReloadReady}
          busy={hotReloadBusy}
          onClick={triggerHotReload}
        />
        <SavedServerSwitch
          history={metricsPanelHistory}
          currentId={currentMetricsPanelId}
          onApply={applySavedMetricsPanel}
        />
      </div>
    </header>
  );
}
