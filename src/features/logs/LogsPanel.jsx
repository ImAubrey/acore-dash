import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchJson } from '../../dashboardShared';
import { joinClassNames } from '../common/classNames.js';
import { usePageActive } from '../common/pageActive';
import { HeaderSearchInput, PanelHeader } from '../common/panelPrimitives';
import { ScrollArea } from '../common/ScrollArea';
import { LOG_LEVELS, getLogLineLevel, markLogTokens } from './logLines';
import { useLogStream } from './useLogStream';

function LogSwitch({ on, state = on ? 'live' : 'paused', title, onClick, children }) {
  return (
    <button type="button" className={`pill ${state}`} onClick={onClick} title={title}>{children}</button>
  );
}

export function LogsPanel({
  apiBase,
  accessKey,
  logsDisabled,
  setLogsDisabled,
  logsPaused,
  setLogsPaused,
  autoScroll,
  setAutoScroll,
  logLevel,
  setLogLevel
}) {
  const active = usePageActive();
  const { lines, status } = useLogStream({
    apiBase,
    accessKey,
    level: logLevel,
    disabled: logsDisabled,
    paused: logsPaused
  });
  const viewportRef = useRef(null);
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const shown = useMemo(
    () => (term ? lines.filter(({ text }) => text.toLowerCase().includes(term)) : lines),
    [lines, term]
  );

  // The level is a setting of the server, which another console may have changed.
  useEffect(() => {
    if (!active) return undefined;
    let current = true;
    fetchJson(`${apiBase}/logs/config`).then((resp) => {
      if (!current) return;
      if (typeof resp.level === 'string' && resp.level) setLogLevel(resp.level);
      else if (typeof resp.debug === 'boolean') setLogLevel(resp.debug ? 'debug' : 'default');
    }, () => {});
    return () => {
      current = false;
    };
  }, [active, apiBase, accessKey]);

  const applyLogLevel = async (level) => {
    setLogLevel(level);
    try {
      await fetchJson(`${apiBase}/logs/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ level })
      });
    } catch (_err) {
      setLogLevel(logLevel);
    }
  };

  useEffect(() => {
    if (autoScroll && viewportRef.current) viewportRef.current.scrollTop = 0;
  }, [lines, autoScroll]);

  return (
    <section className="panel logs">
      <PanelHeader
        title="Logs"
        actions={(
          <>
            <LogSwitch
              state={logsDisabled ? 'paused' : status}
              title={logsDisabled ? 'Enable log streaming' : 'Disable log streaming'}
              onClick={() => {
                setLogsDisabled(!logsDisabled);
                setLogsPaused(false);
              }}
            >
              {status}
            </LogSwitch>
            <LogSwitch
              on={!logsPaused}
              title={logsPaused ? 'Resume log updates' : 'Pause log updates'}
              onClick={() => setLogsPaused(!logsPaused)}
            >
              {logsPaused ? 'resume' : 'pause'}
            </LogSwitch>
            <select
              className={`pill ${logLevel === 'default' ? 'paused' : 'live'}`}
              value={logLevel}
              onChange={(event) => applyLogLevel(event.target.value)}
              title="Set log level"
              aria-label="Log level"
            >
              {LOG_LEVELS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
            <HeaderSearchInput
              value={query}
              setValue={setQuery}
              placeholder="Search log lines..."
              ariaLabel="Search log lines"
            />
            <LogSwitch
              on={autoScroll}
              title={autoScroll ? 'Disable auto-scroll' : 'Enable auto-scroll'}
              onClick={() => setAutoScroll(!autoScroll)}
            >
              {autoScroll ? 'auto-scroll' : 'manual'}
            </LogSwitch>
          </>
        )}
      />
      <ScrollArea className="log-view" viewportRef={viewportRef} ariaLabel="Streaming log output">
        {shown.length > 0 ? shown.map(({ id, text }) => (
          <div className={joinClassNames('log-line', getLogLineLevel(text))} key={id}>{markLogTokens(text)}</div>
        )) : (
          <div className="log-empty">
            {logsDisabled
              ? 'Logs are disabled. Toggle to start.'
              : lines.length > 0 ? 'No matching logs.' : status === 'live' ? 'No logs yet.' : ''}
          </div>
        )}
      </ScrollArea>
    </section>
  );
}
