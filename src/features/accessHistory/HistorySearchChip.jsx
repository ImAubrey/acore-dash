import { historyTokenLabel, invertHistoryToken } from './historySearch';
import { SearchConditionChip } from '../connections/ConnectionSearchInput';

export function HistorySearchChip({ token, replace, remove, t }) {
  return (
    <SearchConditionChip label={historyTokenLabel(token)} excluded={token.startsWith('!')}
      toggle={() => replace(invertHistoryToken(token))} remove={remove} t={t} />
  );
}
