import { useLayoutEffect, useRef, useState } from 'react';
import {
  countOverflowingTokens,
  invertTerm,
  isExcludedTerm,
  serializeConnectionSearchValue,
  splitConnectionSearchValue
} from './connectionSearch';

export function SearchConditionChip({ label, excluded, toggle, remove, t }) {
  const action = excluded ? t('改为包含', 'Include') : t('改为排除', 'Exclude');
  return (
    <span className={`history-search-chip${excluded ? ' is-excluded' : ''}`} onClick={e => e.stopPropagation()}>
      <button type="button" className="history-chip-toggle" aria-pressed={excluded}
        aria-label={`${action} ${label}`} title={`${action} ${label}`} onClick={toggle}>
        {excluded && <span aria-hidden="true">− </span>}{label}
      </button>
      <button type="button" className="history-chip-remove" onClick={remove}
        aria-label={`${t('删除', 'Remove')} ${label}`} title={t('删除条件', 'Remove condition')}>×</button>
    </span>
  );
}

function useTrackOverflow(enabled, value) {
  const trackRef = useRef(null);
  const [hiddenCount, setHiddenCount] = useState(0);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!enabled || !track) return undefined;
    const measure = () => {
      const gap = Number.parseFloat(window.getComputedStyle(track).columnGap || '0') || 0;
      const widths = Array.from(track.children)
        .filter((child) => child.tagName !== 'INPUT')
        .map((child) => child.getBoundingClientRect().width);
      setHiddenCount(countOverflowingTokens(widths, track.clientWidth, gap));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [enabled, value]);

  return { trackRef, hiddenCount };
}

export function ConnectionSearchInput({
  value,
  setValue,
  placeholder,
  ariaLabel = 'Search all connection fields',
  compact = false,
  invertible = false,
  uiLanguage,
  renderToken,
  commitValue = setValue
}) {
  const inputRef = useRef(null);
  const { tokens, draft } = splitConnectionSearchValue(value, invertible);
  const t = (zh, en) => uiLanguage === 'zh' ? zh : en;
  const hasValue = tokens.length > 0 || Boolean(draft);
  const { trackRef, hiddenCount } = useTrackOverflow(compact, value);

  const updateValue = (nextTokens, nextDraft = '') => {
    commitValue(serializeConnectionSearchValue(nextTokens, nextDraft));
  };

  const handleInputChange = (event) => {
    const nextDraft = event.target.value;
    const combined = tokens.length > 0
      ? `${tokens.join(' ')} ${nextDraft}`
      : nextDraft;
    setValue(combined);
  };

  const handleInputKeyDown = (event) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && draft.trim()) {
      event.preventDefault();
      updateValue([...tokens, draft], '');
      return;
    }
    if (!renderToken && event.key === 'Backspace' && !draft && tokens.length > 0) {
      event.preventDefault();
      updateValue(tokens.slice(0, -1), '');
    }
  };

  const removeToken = (index) => {
    updateValue(tokens.filter((_, tokenIndex) => tokenIndex !== index), draft);
    inputRef.current?.focus();
  };

  const clearSearch = () => {
    commitValue('');
    inputRef.current?.focus();
  };

  const fields = (
    <>
      {tokens.map((token, index) => renderToken ? renderToken({
        token, index, remove: () => removeToken(index),
        replace: next => updateValue(tokens.map((v, i) => i === index ? next : v), draft),
      }) : invertible ? (
        <SearchConditionChip
          key={index}
          label={isExcludedTerm(token) ? token.slice(1) : token}
          excluded={isExcludedTerm(token)}
          toggle={() => updateValue(tokens.map((v, i) => i === index ? invertTerm(v) : v), draft)}
          remove={() => removeToken(index)}
          t={t}
        />
      ) : (
      <button
        type="button"
        className="connection-search-token"
        key={`${token}:${index}`}
        onClick={(event) => {
          event.stopPropagation();
          removeToken(index);
        }}
        aria-label={`Remove search condition ${token}`}
        title={`Remove condition: ${token}`}
      >
        <span>{token}</span>
        <span className="connection-search-token-remove" aria-hidden="true">×</span>
      </button>
    ))}
    <input
      ref={inputRef}
      type="text"
      value={draft}
      onChange={handleInputChange}
      onKeyDown={handleInputKeyDown}
      placeholder={tokens.length > 0 ? 'Add condition…' : placeholder}
      aria-label={ariaLabel}
      autoComplete="off"
    />
    </>
  );

  return (
    <div
      className={`connections-search connection-token-search${compact ? ' is-compact' : ''}${hiddenCount > 0 ? ' is-overflowing' : ''}`}
      onClick={() => inputRef.current?.focus()}
    >
      {compact ? <div className="connection-search-track" ref={trackRef}>{fields}</div> : fields}
      {hiddenCount > 0 ? (
        <span className="connection-search-more" aria-hidden="true">+{hiddenCount}</span>
      ) : null}
      {hasValue ? (
        <button
          type="button"
          className="clearable-input-button connection-token-search-clear"
          onClick={(event) => {
            event.stopPropagation();
            clearSearch();
          }}
          aria-label="Clear all search conditions"
          title="Clear all search conditions"
        >
          X
        </button>
      ) : null}
    </div>
  );
}
