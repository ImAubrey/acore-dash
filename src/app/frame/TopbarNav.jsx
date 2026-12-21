import React from 'react';
import { ScrollArea } from '../../features/common/ScrollArea';
import { PageIcon, pageHref } from '../pages.jsx';
import { useTopbarLayout } from './topbarLayout';

// Page links. They collapse into a menu button when the row does not fit;
// that needs the measured width of the links, so it is the one part of the
// topbar laid out from script instead of CSS.
export function TopbarNav({ page, pages }) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const { wrapRef, navRef, collapsed, aligned } = useTopbarLayout(page);
  const currentLabel = pages.find((item) => item.key === page)?.label || 'Menu';
  const wrapClassName = [
    'topbar-nav',
    collapsed ? 'is-collapsed' : 'is-expanded',
    aligned ? 'is-aligned' : ''
  ].filter(Boolean).join(' ');

  React.useEffect(() => {
    setMenuOpen(false);
  }, [page, collapsed]);

  return (
    <div className={wrapClassName} ref={wrapRef}>
      <button
        type="button"
        className="topbar-nav-toggle"
        aria-expanded={menuOpen}
        aria-controls="topbar-menu"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span className="topbar-nav-toggle-icon" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span>{currentLabel}</span>
      </button>
      <ScrollArea
        className={`topbar-nav-scroll${menuOpen ? ' is-open' : ''}`}
        viewportAs="nav"
        viewportRef={navRef}
        viewportClassName={`topbar-nav-links${menuOpen ? ' is-open' : ''}`}
        viewportProps={{
          id: 'topbar-menu',
          'aria-label': 'Topbar',
          'aria-hidden': collapsed && !menuOpen ? true : undefined
        }}
        axis={collapsed ? 'vertical' : 'horizontal'}
        ariaLabel="Page navigation"
      >
        {pages.map((item) => (
          <a
            key={item.key}
            href={pageHref(item.key)}
            className={`topbar-nav-link${page === item.key ? ' active' : ''}`}
            aria-current={page === item.key ? 'page' : undefined}
            onClick={() => setMenuOpen(false)}
          >
            <span className="topbar-nav-link-icon"><PageIcon pageKey={item.key} /></span>
            <span>{item.label}</span>
          </a>
        ))}
      </ScrollArea>
    </div>
  );
}
