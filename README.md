# acore-dash

Web dashboard for the acore core. It is one static page; pages are addressed
with hashes (`#/dashboard`, `#/connections`, …), so `dist/` can be served from
any path, including a sub-path or an unpacked zip.

## Build

Needs npm 9.6.5 or newer. The Node runtime for the build (22.23.4) comes from
the `node` dev dependency, so npm scripts run on it whatever Node is installed.

```sh
npm ci
npm test
npm run build      # writes dist/
npm run dev        # http://localhost:5173, /api proxied to VITE_API_PROXY_TARGET
```

The page asks its own origin for the metrics API until an address is entered.
Build with `VITE_API_BASE=http://host:port` to start with another one.

`dist/` is committed; rebuild it with every source change. The core's
releases ship its contents as `acore-dash.zip`. Vercel builds the
same way (`vercel.json`).

## Layout

Astro renders the document and mounts the React app as one client-only island.

| Path | What it is |
|---|---|
| `src/pages/index.astro` | The only page: layout plus the app island |
| `src/layouts/ConsoleLayout.astro` | `<head>`, fonts, icons, global styles |
| `src/DashboardApp.jsx` | Puts the console together: saved servers and keys, the shared hooks, the props of each page |
| `src/app/pages.jsx` | The page list: key, label, title, icon, merges. Navigation, routing and titles read it |
| `src/app/useHashPage.js` | Hash routing; unknown or empty hashes go to the dashboard |
| `src/app/usePageData.js` | What each page reads from the server, on entry and ahead of time |
| `src/app/frame/AppFrame.jsx` | Background, scrolling stage, topbar slot, page slot |
| `src/app/frame/Topbar.jsx`, `TopbarNav.jsx` | The one topbar used by every page; its menu floats over the page |
| `src/app/frame/PageOutlet.jsx` | Mounts a page on its first visit and keeps it |
| `src/features/<page>/` | Page content and its state hooks |
| `src/features/config/` | Reading, editing and saving the config, one row per section and kind of entry |
| `src/features/server/` | State that belongs to one server |
| `src/features/common/` | Dialogs, cards, lists, editors and hooks every page shares |
| `src/styles/` | `base.css` holds the tokens, then one file per shared part or page, joined by `index.css` |

### Pages stay

Switching pages replaces nothing. A visited page stays mounted and hidden with
its elements, inputs and scroll position, and a hidden page is not drawn again
until it is back. For that to work:

- Data is refreshed behind what is on screen. Keep the known value until the
  answer arrives, also after a failed read, and show a loading state only when
  nothing is known yet.
- Timers and streams of a page run through `usePageInterval` or
  `usePageActive`, so they stop with the page. The live connections are one
  stream for all pages, opened in `DashboardApp`.
- State about a server goes through `useServerState`, which starts over when
  the server changes and drops late answers from the previous one.
- Functions given to pages come from `useStableActions`. A page is redrawn
  when one of its props changes, so new objects on every render cost a redraw
  of the page for each connection snapshot.

### Adding a page

1. Add an entry to `PAGE_LIST` in `src/app/pages.jsx`.
2. Map the key to its component in `PAGE_VIEWS` in `src/app/frame/PageOutlet.jsx`.
3. Pass its props under the same key in `pageProps` in `src/DashboardApp.jsx`.
4. If it shows data that is read once, name it in `PAGE_DATA` in `src/app/usePageData.js`.

Pages style their own content only. Spacing around the page, the topbar and
its breakpoints belong to `src/styles/frame.css`; a page never overrides them.
Buttons, pills, cards, forms and dialogs have one design each, in
`controls.css`, `panel.css`, `entities.css`, `editors.css` and `dialogs.css`.

The frame scrolls. A page whose columns scroll on their own puts `fills-page`
on its panel and a `ScrollArea` around each column, as the rules page does.

Nothing is outlined. A block stands out by its colour: light and tinted
surfaces take turns, from the panel through the section to the row. A surface
that holds other blocks or controls sets `--inset` to the colour they take, and
those use `var(--inset)` as their background (see the tokens in `base.css`).

Drop-down lists are `src/features/common/Select.jsx`, never a native
`<select>`: its list can neither be styled nor made as wide as its texts.
