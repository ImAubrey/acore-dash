import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { joinClassNames } from './classNames.js';
import { usePageActive } from './pageActive';
import { edgeOption, findOptionIndex, matchOption, placeMenu, stepOption } from './selectList.js';

const TYPE_PAUSE_MS = 700;

function Caret() {
  return (
    <svg className="select-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Check() {
  return (
    <svg className="select-check" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2.5 6.4 5 8.8l4.5-5.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The one drop-down list of the console. `options` are `{ value, label }` with
 * an optional second line `detail` and `disabled`; `onChange` gets the value of
 * the chosen option as it was given. A value that is not among the options is
 * shown as it is; `placeholder` stands in for an empty one. `mono` is for
 * addresses. The list floats above everything and is as wide as its texts, so a
 * narrow control never cuts them.
 */
export function Select({
  id,
  value,
  options,
  onChange,
  placeholder = '',
  disabled = false,
  className,
  title,
  ariaLabel,
  mono = false,
  autoFocus = false,
  defaultOpen = false
}) {
  const listId = useId();
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const typed = useRef({ letters: '', at: 0 });
  const pageActive = usePageActive();
  const [open, setOpen] = useState(defaultOpen);
  const [active, setActive] = useState(() => (defaultOpen ? edgeOption(options) : -1));
  const [box, setBox] = useState(null);

  const chosenIndex = findOptionIndex(options, value);
  const chosen = options[chosenIndex];
  const text = chosen ? chosen.label : String(value ?? '');
  const shown = open && pageActive && !disabled;

  const show = (index = chosenIndex) => {
    setActive(index >= 0 ? index : edgeOption(options));
    setOpen(true);
  };
  const choose = (index) => {
    const option = options[index];
    setOpen(false);
    if (option && !option.disabled && index !== chosenIndex) onChange(option.value);
  };

  useEffect(() => {
    if (!pageActive || disabled) setOpen(false);
  }, [pageActive, disabled]);

  useLayoutEffect(() => {
    if (!shown) {
      setBox(null);
      return undefined;
    }
    const place = () => {
      if (!buttonRef.current || !listRef.current) return;
      setBox(placeMenu(buttonRef.current.getBoundingClientRect(), listRef.current.offsetWidth, {
        width: window.innerWidth,
        height: window.innerHeight
      }));
    };
    const onScroll = (event) => {
      if (!listRef.current?.contains(event.target)) place();
    };
    const onPointerDown = (event) => {
      if (!buttonRef.current?.contains(event.target) && !listRef.current?.contains(event.target)) setOpen(false);
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [shown]);

  const placed = Boolean(box);
  useEffect(() => {
    if (shown && placed) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [shown, placed, active]);

  const onKeyDown = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (!shown) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') {
        handled();
        show();
        return;
      }
    } else if (key === 'Escape') {
      handled();
      setOpen(false);
      return;
    } else if (key === 'Enter' || key === ' ') {
      handled();
      choose(active);
      return;
    } else if (key === 'Tab') {
      choose(active);
      return;
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      handled();
      setActive(stepOption(options, active, key === 'ArrowDown' ? 1 : -1));
      return;
    } else if (key === 'Home' || key === 'End') {
      handled();
      setActive(edgeOption(options, key === 'End'));
      return;
    }
    if (key.length !== 1 || key === ' ') return;
    const now = Date.now();
    const letters = (now - typed.current.at < TYPE_PAUSE_MS ? typed.current.letters : '') + key;
    typed.current = { letters, at: now };
    const match = matchOption(options, shown ? active : chosenIndex, letters);
    if (match < 0) return;
    handled();
    show(match);
  };

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        className={joinClassNames('select', mono && 'is-mono', className)}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={shown}
        aria-controls={shown ? listId : undefined}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        disabled={disabled}
        autoFocus={autoFocus}
        onClick={() => (shown ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      >
        <span className={joinClassNames('select-value', !text && 'is-placeholder')}>
          <span>{text || placeholder || '\u00a0'}</span>
          {chosen?.detail ? <small>{chosen.detail}</small> : null}
        </span>
        <Caret />
      </button>
      {shown ? createPortal(
        <div
          ref={listRef}
          id={listId}
          className={joinClassNames('select-menu', mono && 'is-mono')}
          role="listbox"
          aria-label={ariaLabel}
          style={box || { visibility: 'hidden' }}
          // The control keeps the focus, and a list inside a label or a dialog is not a click on them.
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {options.map((option, index) => (
            <div
              key={index}
              id={`${listId}-${index}`}
              className={joinClassNames('select-option', index === active ? 'is-active' : '')}
              role="option"
              aria-selected={index === chosenIndex}
              aria-disabled={option.disabled || undefined}
              onPointerMove={() => {
                if (!option.disabled && index !== active) setActive(index);
              }}
              onClick={() => {
                if (!option.disabled) choose(index);
              }}
            >
              <span className="select-value">
                <span>{option.label}</span>
                {option.detail ? <small>{option.detail}</small> : null}
              </span>
              {index === chosenIndex ? <Check /> : null}
            </div>
          ))}
        </div>,
        document.body
      ) : null}
    </>
  );
}
