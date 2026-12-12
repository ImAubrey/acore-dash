import React, { useState } from 'react';
import { HistoryPopover } from './HistoryPopover';
import {
  dayKey,
  keyToDate,
  monthGrid,
  orderDays,
  rangeInputs,
  shiftMonth,
  splitInput,
} from './historyCalendar';

const PRESETS = [
  ['1', '最近 1 小时', 'Last hour'],
  ['24', '最近 24 小时', 'Last 24 hours'],
  ['all', '全部保留历史', 'All retained history'],
];

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

function RangeCalendar({ draft, onChange, minMs, close, t, locale }) {
  const custom = draft.range === 'custom';
  const storedFrom = custom ? splitInput(draft.from) : null;
  const storedTo = custom ? splitInput(draft.to) : null;
  const today = dayKey(new Date());
  const firstDay = minMs > 0 ? dayKey(new Date(minMs)) : '';
  const anchor = keyToDate(storedTo?.key || today);
  const [view, setView] = useState({ year: anchor.getFullYear(), month: anchor.getMonth() });
  const [start, setStart] = useState(storedFrom?.key || '');
  const [end, setEnd] = useState(storedTo?.key || '');
  const [hover, setHover] = useState('');
  const [startTime, setStartTime] = useState(storedFrom?.time || '00:00');
  const [endTime, setEndTime] = useState(storedTo?.time || '23:59');

  const picking = Boolean(start && !end);
  const [low, high] = start ? orderDays(start, end || (picking && hover) || start) : ['', ''];
  const title = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' })
    .format(new Date(view.year, view.month, 1));
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(new Date(2024, 0, 1 + index)));
  const dayTitle = new Intl.DateTimeFormat(locale, { dateStyle: 'full' });
  const next = shiftMonth(view.year, view.month, 1);
  const nextDisabled = dayKey(new Date(next.year, next.month, 1)) > today;
  const prevDisabled = Boolean(firstDay) && dayKey(new Date(view.year, view.month, 1)) <= firstDay;

  const pick = (key) => {
    if (!start || end) {
      setStart(key);
      setEnd('');
    } else {
      const [a, b] = orderDays(start, key);
      setStart(a);
      setEnd(b);
    }
  };

  const apply = () => {
    if (!start) return;
    const { from, to } = rangeInputs(start, end || start, startTime, endTime);
    if (new Date(from).getTime() >= new Date(to).getTime()) return;
    onChange('custom', from, to);
    close();
  };
  const sameDay = start && (end || start) === start;
  const invalid = Boolean(sameDay && startTime >= endTime);

  return (
    <div className="history-range-panel">
      <div className="history-range-presets">
        {PRESETS.map(([value, cn, en]) => (
          <button
            key={value}
            type="button"
            className={`view-pill ${draft.range === value ? 'active' : ''}`}
            aria-pressed={draft.range === value}
            onClick={() => {
              onChange(value, '', '');
              close();
            }}
          >
            {t(cn, en)}
          </button>
        ))}
      </div>
      <div className="history-calendar">
        <div className="history-calendar-head">
          <button type="button" className="history-calendar-nav" disabled={prevDisabled}
            aria-label={t('上个月', 'Previous month')}
            onClick={() => setView(shiftMonth(view.year, view.month, -1))}>‹</button>
          <strong aria-live="polite">{title}</strong>
          <button type="button" className="history-calendar-nav" disabled={nextDisabled}
            aria-label={t('下个月', 'Next month')}
            onClick={() => setView(next)}>›</button>
        </div>
        <div className="history-calendar-grid" onPointerLeave={() => setHover('')}>
          {weekdays.map((name, index) => (
            <span key={index} className="history-calendar-weekday" aria-hidden="true">{name}</span>
          ))}
          {monthGrid(view.year, view.month).map((cell) => {
            const disabled = cell.key > today || (firstDay && cell.key < firstDay);
            const inRange = low && cell.key >= low && cell.key <= high;
            const classes = [
              'history-calendar-day',
              cell.inMonth ? '' : 'is-outside',
              cell.key === today ? 'is-today' : '',
              inRange ? 'is-in-range' : '',
              inRange && cell.key === low ? 'is-range-start' : '',
              inRange && cell.key === high ? 'is-range-end' : '',
            ].filter(Boolean).join(' ');
            return (
              <button
                key={cell.key}
                type="button"
                className={classes}
                disabled={disabled}
                aria-pressed={Boolean(inRange)}
                aria-label={dayTitle.format(keyToDate(cell.key))}
                onClick={() => pick(cell.key)}
                onPointerEnter={() => setHover(cell.key)}
                onFocus={() => setHover(cell.key)}
              >
                <span>{cell.day}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="history-range-times">
        <label>
          {t('开始时间', 'Start time')}
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value || '00:00')} />
        </label>
        <label>
          {t('结束时间', 'End time')}
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value || '23:59')} />
        </label>
        <button type="button" className="primary small" disabled={!start || invalid} onClick={apply}>
          {t('应用', 'Apply')}
        </button>
      </div>
    </div>
  );
}

// Time range trigger + popover: quick presets, a month calendar for picking a day or a span
// of days, and start/end times.
export function HistoryRangePicker({ draft, onChange, minMs = 0, zh, t }) {
  const locale = zh ? 'zh-CN' : 'en';
  let text = PRESETS.find(([value]) => value === draft.range);
  text = text ? t(text[1], text[2]) : t('自定义', 'Custom');
  if (draft.range === 'custom' && draft.from && draft.to) {
    const stamp = new Intl.DateTimeFormat(locale, {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    });
    text = `${stamp.format(new Date(draft.from))} – ${stamp.format(new Date(draft.to))}`;
  }
  return (
    <div className="history-range">
      <span className="history-range-caption">{t('时间范围', 'Time range')}</span>
      <HistoryPopover
        className="ghost small history-range-trigger"
        title={t('时间范围', 'Time range')}
        label={
          <>
            <CalendarIcon />
            <span className="history-range-text">{text}</span>
            <span aria-hidden="true">▾</span>
          </>
        }
      >
        {(close) => (
          <RangeCalendar draft={draft} onChange={onChange} minMs={minMs} close={close} t={t} locale={locale} />
        )}
      </HistoryPopover>
    </div>
  );
}
