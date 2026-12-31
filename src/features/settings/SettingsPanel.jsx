import { CONNECTION_REFRESH_OPTIONS, formatMetricsPanelOptionLabel, isFailedStatusText } from '../../dashboardShared';
import { CONFIG_JSON5_HINT } from '../common/configJson.js';
import { Json5Editor } from '../common/editorParts';
import { EyeIcon, PanelHeader, SectionList, StatusText } from '../common/panelPrimitives';
import { CloseIcon } from '../connections/actionIcons';

function SavedMetricsPanels({
  metricsPanelHistory,
  currentMetricsPanelId,
  metricsKeyVisible,
  applySavedMetricsPanel,
  removeSavedMetricsPanel
}) {
  const hasSavedPanels = Array.isArray(metricsPanelHistory) && metricsPanelHistory.length > 0;

  return (
    <div className="metrics-history">
      <div className="metrics-history-head">
        <span className="metrics-history-title">Saved metrics panels</span>
        <span className="hint">Click an address to switch, or the cross to remove it.</span>
      </div>
      {hasSavedPanels ? (
        <div className="metrics-history-list">
          {metricsPanelHistory.map((item) => {
            const optionLabel = formatMetricsPanelOptionLabel(item);
            const isActive = String(item.id || '') === String(currentMetricsPanelId || '');
            return (
              <div className={`metrics-history-item${isActive ? ' active' : ''}`} key={item.id}>
                <div className="metrics-history-top">
                  <button
                    type="button"
                    className="metrics-history-entry"
                    title={optionLabel ? `Switch to ${optionLabel}` : `Switch to ${item.base}`}
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => applySavedMetricsPanel(item)}
                  >
                    <span className="mono metrics-history-base">{item.base}</span>
                  </button>
                  <button
                    type="button"
                    className="action-icon-button action-icon-danger"
                    title="Remove saved panel"
                    aria-label="Remove saved panel"
                    onClick={() => removeSavedMetricsPanel(item.id)}
                  >
                    <CloseIcon />
                  </button>
                </div>
                <div className="metrics-history-keyline">
                  <span>key</span>
                  <span className="mono metrics-history-key-value">
                    {item.key ? (metricsKeyVisible ? item.key : '••••••••') : '(empty)'}
                  </span>
                </div>
                <div className="metrics-history-keyline">
                  <span>refresh</span>
                  <span className="mono metrics-history-key-value">{item.connRefreshInterval || 1}s</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="hint">No saved metrics panels yet.</div>
      )}
    </div>
  );
}

function MainConfigEditor({ editor }) {
  const { ready, text, dirty, saving, path } = editor;
  const status = editor.status || editor.error;
  const reload = () => editor.load({ force: true });
  return (
    <div className="group-card">
      <div className="group-header">
        <div>
          <h3>Main config editor</h3>
          <p className="group-meta">Edit Observatory, log, metrics or stats. Omitted sections stay unchanged.</p>
          {path ? <p className="group-meta mono">Config: {path}</p> : null}
        </div>
        <div className="group-actions">
          {dirty ? <span className="meta-pill">Unsaved changes</span> : null}
          <button className="ghost" type="button" onClick={reload} disabled={saving}>Reload config</button>
          <button className="ghost" type="button" onClick={editor.reset} disabled={!dirty || saving}>Reset</button>
          <button className="ghost" type="button" onClick={editor.format} disabled={!ready || saving}>Format</button>
          <button className="primary" type="button" onClick={editor.save} disabled={!ready || saving}>
            {saving ? 'Saving...' : 'Save main'}
          </button>
        </div>
      </div>
      <SectionList section={editor} onRetry={reload}>
        <StatusText text={status} danger={isFailedStatusText(status)} />
        <p className="group-meta">{CONFIG_JSON5_HINT}</p>
        <Json5Editor
          value={text}
          onChange={(value) => editor.changeText(value)}
          disabled={saving}
          label="Edit main config JSON5"
        />
      </SectionList>
    </div>
  );
}

export function SettingsPanel({
  uiLanguage,
  openHistory,
  metricsHttp,
  setMetricsHttp,
  metricsKeyVisible,
  setMetricsKeyVisible,
  metricsAccessKey,
  setMetricsAccessKey,
  metricsPanelHistory,
  currentMetricsPanelId,
  applyMetricsSettings,
  applySavedMetricsPanel,
  removeSavedMetricsPanel,
  connRefreshInterval,
  applyConnRefreshInterval,
  flushDnsCache,
  dnsCacheFlushBusy,
  triggerRestart,
  restartCooldown,
  controlBusy,
  settingsPath,
  uiStatePath,
  startupInfo,
  unconfirmedReload,
  recheckReload,
  mainEditor
}) {
  return (
    <section className="panel settings">
      <PanelHeader title="Settings" />
      <SavedMetricsPanels
        metricsPanelHistory={metricsPanelHistory}
        currentMetricsPanelId={currentMetricsPanelId}
        metricsKeyVisible={metricsKeyVisible}
        applySavedMetricsPanel={applySavedMetricsPanel}
        removeSavedMetricsPanel={removeSavedMetricsPanel}
      />
      <div className="settings-inline">
        <div className="control-block">
          <label>Metrics HTTP</label>
          <input
            value={metricsHttp}
            onChange={(event) => setMetricsHttp(event.target.value)}
            placeholder="http://127.0.0.1:8080"
          />
          <span className="hint">Leave empty to use the default base.</span>
        </div>
        <div className="control-block">
          <label>Metrics Access Key</label>
          <div className="input-with-action">
            <input
              type={metricsKeyVisible ? 'text' : 'password'}
              value={metricsAccessKey}
              onChange={(event) => setMetricsAccessKey(event.target.value)}
              placeholder="optional"
              autoComplete="off"
            />
            <button
              type="button"
              className="ghost icon-button"
              onClick={() => setMetricsKeyVisible((prev) => !prev)}
              title={metricsKeyVisible ? 'Hide key' : 'Show key'}
              aria-label={metricsKeyVisible ? 'Hide key' : 'Show key'}
            >
              <EyeIcon hidden={metricsKeyVisible} />
            </button>
          </div>
          <span className="hint">Optional. Sent as X-Access-Key header (streams use access_key).</span>
        </div>
        <div className="control-block">
          <label>Connections auto refresh</label>
          <select
            value={connRefreshInterval}
            onChange={(event) => applyConnRefreshInterval(event.target.value)}
            aria-label="Connections auto refresh"
          >
            {CONNECTION_REFRESH_OPTIONS.map((seconds) => (
              <option key={seconds} value={seconds}>{seconds}s</option>
            ))}
          </select>
          <span className="hint">Applies immediately to the live connections stream.</span>
        </div>
      </div>
      <div className="settings-actions">
        <div className="settings-buttons">
          <button className="ghost" type="button" onClick={applyMetricsSettings}>
            Apply
          </button>
          <button
            className="ghost"
            type="button"
            onClick={flushDnsCache}
            disabled={dnsCacheFlushBusy}
          >
            {dnsCacheFlushBusy ? 'Flushing DNS...' : 'Flush DNS cache'}
          </button>
          <button className="ghost" type="button" onClick={() => openHistory({ settings: true })}>
            {uiLanguage === 'zh' ? '本机访问历史设置' : 'Local access history settings'}
          </button>
          <button className="danger" type="button" onClick={triggerRestart} disabled={controlBusy || restartCooldown > 0}>
            {restartCooldown > 0 ? `Restart core (${restartCooldown}s)` : 'Restart core'}
          </button>
        </div>
        <div className="settings-meta">
          {unconfirmedReload && (
            <span className="status" role="status">
              {unconfirmedReload.mode === 'restart' ? 'Restart' : 'Hot reload'} result unknown.{' '}
              {unconfirmedReload.id ? (
                <button className="ghost" type="button" onClick={recheckReload} disabled={controlBusy}>
                  Recheck task {unconfirmedReload.id}
                </button>
              ) : 'No task ID was returned. Check the running configuration.'}
            </span>
          )}
          {settingsPath ? <span className="status">Config: {settingsPath}</span> : null}
          {uiStatePath ? <span className="status">UI state: {uiStatePath}</span> : null}
          {startupInfo.available ? <span className="status">Startup info: ready</span> : null}
          {!startupInfo.available && startupInfo.detail ? (
            <span className="status">Startup info: {startupInfo.detail}</span>
          ) : null}
        </div>
      </div>
      <MainConfigEditor editor={mainEditor} />
    </section>
  );
}
