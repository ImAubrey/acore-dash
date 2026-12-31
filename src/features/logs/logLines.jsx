import { isLikelyIPv6 } from '../../dashboardShared';

export const LOG_MAX_LINES = 500;

export const LOG_LEVELS = [
  { value: 'default', label: 'default' },
  { value: 'error', label: 'error' },
  { value: 'warning', label: 'warn' },
  { value: 'info', label: 'info' },
  { value: 'debug', label: 'debug' }
];

// The colour of a level, and the words in a line that stand for it.
const LEVEL_WORDS = [
  ['error', ['error', 'fatal', 'panic']],
  ['warn', ['warn', 'warning']],
  ['info', ['info']],
  ['debug', ['debug']],
  ['trace', ['trace']]
];
const LEVEL_PATTERNS = LEVEL_WORDS.map(([level, words]) => [level, new RegExp(`\\b(?:${words.join('|')})\\b`, 'i')]);
const LEVEL_OF_WORD = new Map(LEVEL_WORDS.flatMap(([level, words]) => words.map((word) => [word, level])));
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const TOKENS = new RegExp(
  `(\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b|\\b(?:[a-f0-9]{0,4}:){2,7}[a-f0-9]{0,4}\\b|\\b(?:${[...LEVEL_OF_WORD.keys()].join('|')})\\b)`,
  'gi'
);

export const getLogLineLevel = (text) => LEVEL_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] || '';

/** The text of a line, with its addresses and level words marked. */
export const markLogTokens = (text) => text.split(TOKENS).map((part, index) => {
  const level = LEVEL_OF_WORD.get(part.toLowerCase());
  if (level) return <span className={`log-token log-keyword ${level}`} key={index}>{part}</span>;
  if (IPV4.test(part) || isLikelyIPv6(part)) return <span className="log-token log-ip" key={index}>{part}</span>;
  return part;
});
