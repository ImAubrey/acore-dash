import { useEffect, useId, useState } from 'react';
import { EmptyState, StatusText } from '../common/panelPrimitives';
import { HistoryBlockedRanking } from './HistoryBlockedRanking';
import { historyRequest } from './historyApi';

const formatCount = new Intl.NumberFormat();

function firstPage(tag) {
  return { tag, page: 0, cursors: [null], maxBlocked: 0 };
}

export function HistoryOutboundRanking({ request, filterKey, outbounds, preferredOutlet, rememberOutlet, pageSize, explain, t }) {
  const outletId = useId();
  const [selection, setSelection] = useState(() => {
    const initial = outbounds.find(({ tag }) => tag === preferredOutlet) ??
      outbounds.find(({ blocked, unknown }) => blocked > unknown) ?? outbounds[0];
    return firstPage(initial.tag);
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const { tag, page, cursors, maxBlocked } = selection;
  const { url, key, cluster, token } = request;
  const outbound = outbounds.find((entry) => entry.tag === tag);
  const name = (tag) => tag || t('未分配出口', 'Unassigned outbound');

  useEffect(() => {
    const controller = new AbortController();
    historyRequest(url, {
      key,
      cluster,
      token,
      signal: controller.signal,
      body: {
        ...JSON.parse(filterKey),
        view: 'domains',
        blockedOnly: true,
        blockedOutbound: tag,
        sort: 'blocked',
        order: 'desc',
        limit: pageSize,
        cursor: cursors[page] || undefined,
      },
    })
      .then((next) => {
        if (!controller.signal.aborted) setResult(next);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [url, key, cluster, token, filterKey, tag, page, cursors, pageSize]);

  function select(tag) {
    setResult(null);
    setError('');
    rememberOutlet(tag);
    setSelection(firstPage(tag));
  }

  function turn(to, cursor) {
    setSelection({
      ...selection,
      page: to,
      cursors: cursor ? [...cursors.slice(0, to), cursor] : cursors,
      maxBlocked: page === 0 ? result.rows[0]?.blocked : maxBlocked,
    });
    setResult(null);
    setError('');
  }

  return (
    <section className="history-outbound-ranking" aria-busy={!result && !error}>
      <div className="history-outbound-summary">
        <label htmlFor={outletId}>{t('出口', 'Outbound')}</label>
        <select id={outletId} value={tag} onChange={(e) => select(e.target.value)}>
          {outbounds.map((entry) => (
            <option key={entry.tag} value={entry.tag}>
              {name(entry.tag)} · {formatCount.format(entry.blocked)}
            </option>
          ))}
        </select>
        <span>{t('封禁总数', 'Total blocked')} <strong className="mono">{formatCount.format(outbound.blocked)}</strong></span>
        {outbound.unknown > 0 && (
          <span>{t('域名未知', 'Unknown domain')} <strong className="mono">{formatCount.format(outbound.unknown)}</strong></span>
        )}
      </div>
      {error ? (
        <div role="alert"><StatusText danger text={explain(error)} /></div>
      ) : result ? (
        result.rows.length > 0 ? (
          <>
            <HistoryBlockedRanking
              rows={result.rows}
              offset={page * pageSize}
              maxBlocked={page === 0 ? result.rows[0].blocked : maxBlocked}
              t={t}
            />
            {(page > 0 || result.nextCursor) && (
              <footer className="history-pagination">
                <button className="ghost small" type="button" disabled={!page} onClick={() => turn(page - 1)}>
                  {t('上一页', 'Previous')}
                </button>
                <button className="ghost small" type="button" disabled={!result.nextCursor} onClick={() => turn(page + 1, result.nextCursor)}>
                  {t('下一页', 'Next')}
                </button>
              </footer>
            )}
          </>
        ) : (
          <EmptyState small message={t('此出口的封禁记录暂无可用域名。', 'Blocked records for this outbound have no known domains.')} />
        )
      ) : (
        <div role="status"><StatusText text={t('正在读取封禁排行…', 'Loading block ranking…')} /></div>
      )}
    </section>
  );
}
