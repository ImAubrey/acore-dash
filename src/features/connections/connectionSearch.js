import { matchesField, readFieldTerm } from './connectionFields.js';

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

// Status labels stay together so "!no payload" excludes the whole state, and
// so does what a field condition has in quotes.
const connectionTokens = (value) => (
  toText(value).trim().replace(/\s+/g, ' ')
    .match(/!?[a-z][a-z0-9-]*:"[^"]*"(?= |$)|!?(?:no payload|partial header|waiting for data|ech mixed|ech\? \(legacy\))(?= |$)|\S+/gi) || []
);

export const getConnectionSearchTerms = (value) => connectionTokens(toText(value).toLowerCase());
export const isExcludedTerm = term => term.startsWith('!') && term.length > 1;
export const invertTerm = term => isExcludedTerm(term) ? term.slice(1) : '!' + term;

export const matchesConnectionSearch = (value, terms, connection) => {
  const normalizedTerms = Array.isArray(terms)
    ? terms
    : getConnectionSearchTerms(terms);
  if (normalizedTerms.length === 0) return true;
  const haystack = toText(value).toLowerCase();
  return normalizedTerms.every((term) => {
    const exclude = isExcludedTerm(term);
    const text = exclude ? term.slice(1) : term;
    const field = readFieldTerm(text);
    const matches = isConnectionIdSearch(text)
      ? matchesConnectionId(connection, text.slice(3))
      : field ? matchesField(connection, field) : haystack.includes(text);
    return exclude ? !matches : matches;
  });
};

// A group's search text also contains every child. Excluding against that
// string would hide unrelated siblings and leave hidden IDs in close actions.
// Conditions on fields are about one flow too: all must hold for the same one.
export function filterConnectionGroups(groups, terms, toSearchText) {
  if (!terms.length) return groups;
  const matches = row => matchesConnectionSearch(toSearchText(row), terms, row);
  if (!terms.some((term) => isExcludedTerm(term) || readFieldTerm(term))) return groups.filter(matches);
  const result = [];
  for (const group of groups) {
    if (!Array.isArray(group.details) || !group.details.length) {
      if (matches(group)) result.push(group);
      continue;
    }
    const details = group.details.filter(matches);
    if (!details.length) continue;
    result.push(details.length === group.details.length ? group
      : { ...group, details, connectionCount: details.length });
  }
  return result;
}

export const splitConnectionSearchValue = (value, groupLabels = false) => {
  const raw = toText(value);
  const parts = groupLabels ? connectionTokens(raw) : raw.trim().split(/\s+/).filter(Boolean);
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

export function toggleConnectionTerm(value, label) {
  const { tokens, draft } = splitConnectionSearchValue(value, true);
  const same = token => (isExcludedTerm(token) ? token.slice(1) : token).toLowerCase() === label.toLowerCase();
  const index = tokens.findIndex(same);
  if (index >= 0) tokens[index] = invertTerm(tokens[index]);
  else if (same(draft)) return serializeConnectionSearchValue([...tokens, invertTerm(draft)]);
  else tokens.push(label);
  return serializeConnectionSearchValue(tokens, draft);
}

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
