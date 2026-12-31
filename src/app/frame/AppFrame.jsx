import { ScrollArea } from '../../features/common/ScrollArea';

/**
 * The page frame: background, watermark, the scrolling stage, the topbar and
 * the pages. Every page gets exactly this frame; spacing comes from the
 * tokens at the top of styles/frame.css.
 */
export function AppFrame({ topbar, children, overlay }) {
  return (
    <div className="app-shell">
      <div className="app-brand-watermark" aria-hidden="true">Acore Control</div>
      <ScrollArea
        className="app-shell-scroll-area"
        viewportClassName="app-shell-scroll-viewport"
        contentClassName="stage"
        ariaLabel="Acore control content"
      >
        {topbar}
        {children}
      </ScrollArea>
      {overlay}
    </div>
  );
}
