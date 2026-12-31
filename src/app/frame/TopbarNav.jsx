import React from 'react';
import { PageIcon, pageHref } from '../pages.jsx';

/**
 * Page links. With `collapsed` they are a menu that floats over the page
 * below its button, so opening it never moves the content.
 */
export function TopbarNav({ page, pages, collapsed, navRef }) {
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef(null);
  const toggleRef = React.useRef(null);
  const current = pages.find((item) => item.key === page);
  const menuOpen = collapsed && open;

  React.useEffect(() => setOpen(false), [page, collapsed]);

  React.useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <div
      className="topbar-nav"
      ref={wrapRef}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={toggleRef}
        type="button"
        className="topbar-nav-toggle"
        aria-expanded={menuOpen}
        aria-controls="topbar-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <PageIcon pageKey={page} />
        <span>{current?.label || 'Menu'}</span>
        <svg className="topbar-nav-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <nav id="topbar-menu" ref={navRef} className={`topbar-nav-links${menuOpen ? ' is-open' : ''}`} aria-label="Pages">
        {pages.map((item) => (
          <a
            key={item.key}
            href={pageHref(item.key)}
            className={`topbar-nav-link${page === item.key ? ' active' : ''}`}
            aria-current={page === item.key ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            <PageIcon pageKey={item.key} />
            <span>{item.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
