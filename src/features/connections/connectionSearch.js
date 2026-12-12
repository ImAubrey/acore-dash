const toText = (value) => String(value ?? '');

const getLegacyConnectionId = (connection) => toText(
  connection?.id ?? connection?.ID ?? connection?.connectionId ?? connection?.connectionID
).trim();

export const getConnectionSearchId = (connection) => toText(connection?.flowId ?? connection?.uuid).trim()
  || getLegacyConnectionId(connection);

export const isConnectionIdSearch = (term) => term.startsWith('id:') && term.length > 3;

const matchesDetailId = (connection, id) => (
  getConnectionSearchId(connection).toLowerCase() === id
  || getLegacyConnectionId(connection).toLowerCase() === id
);

const matchesConnectionId = (connection, id) => (
  matchesDetailId(connection, id)
  || (Array.isArray(connection?.details) && connection.details.some((detail) => matchesDetailId(detail, id)))
);

export const getConnectionSearchTerms = (value) => (
  toText(value)
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
);

export const matchesConnectionSearch = (value, terms, connection) => {
  const normalizedTerms = Array.isArray(terms)
    ? terms
    : getConnectionSearchTerms(terms);
  if (normalizedTerms.length === 0) return true;
  const haystack = toText(value).toLowerCase();
  return normalizedTerms.every((term) => isConnectionIdSearch(term)
    ? matchesConnectionId(connection, term.slice(3))
    : haystack.includes(term));
};

export const splitConnectionSearchValue = (value) => {
  const raw = toText(value);
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { tokens: [], draft: '' };
  }
  if (/\s$/.test(raw)) {
    return { tokens: parts, draft: '' };
  }
  return {
    tokens: parts.slice(0, -1),
    draft: parts[parts.length - 1]
  };
};

export const serializeConnectionSearchValue = (tokens, draft = '') => {
  const normalizedTokens = (Array.isArray(tokens) ? tokens : [])
    .map((token) => toText(token).trim())
    .filter(Boolean);
  const normalizedDraft = toText(draft).trim();
  if (normalizedDraft) {
    return [...normalizedTokens, normalizedDraft].join(' ');
  }
  return normalizedTokens.length > 0 ? `${normalizedTokens.join(' ')} ` : '';
};

const TRACK_INPUT_MIN_WIDTH = 72;

// Counts the conditions that do not fit on the single-line track. The result does not depend
// on whether the track is currently wrapped, so expanding it cannot change the answer.
export function countOverflowingTokens(tokenWidths, trackWidth, gap = 0, inputWidth = TRACK_INPUT_MIN_WIDTH) {
  const widths = Array.isArray(tokenWidths) ? tokenWidths : [];
  if (!(trackWidth > 0) || widths.length === 0) return 0;
  const total = widths.reduce((sum, width) => sum + width + gap, 0) + inputWidth;
  if (total <= trackWidth) return 0;
  let used = 0;
  let visible = 0;
  for (const width of widths) {
    used += width;
    if (used > trackWidth) break;
    visible += 1;
    used += gap;
  }
  return Math.max(1, widths.length - visible);
}
