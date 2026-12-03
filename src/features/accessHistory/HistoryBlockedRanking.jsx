import { ScrollArea } from '../common/ScrollArea';

const formatCount = new Intl.NumberFormat();

export function HistoryBlockedRanking({ rows, offset, maxBlocked, t }) {
  const label = t('域名封禁排行', 'Blocked domain ranking');
  return (
    <ScrollArea className="history-table-scroll" axis="vertical" ariaLabel={label}>
      <table className="history-ranking-table" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{t('排名', 'Rank')}</th>
            <th scope="col">{t('域名', 'Domain')}</th>
            <th scope="col" aria-sort="descending">{t('封禁次数', 'Blocked')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ domain, blocked }, index) => (
            <tr key={domain}>
              <td className="mono">{offset + index + 1}</td>
              <th scope="row">
                <span>{domain}</span>
                <div className="history-ranking-bar" aria-hidden="true">
                  <span style={{ width: `${blocked / maxBlocked * 100}%` }} />
                </div>
              </th>
              <td className="mono">{formatCount.format(blocked)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollArea>
  );
}
