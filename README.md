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

`dist/` is committed; rebuild it with every source change. Vercel builds the
same way (`vercel.json`).

## Layout

Astro renders the document and mounts the React app as one client-only island.

| Path | What it is |
|---|---|
| `src/pages/index.astro` | The only page: layout plus the app island |
| `src/layouts/ConsoleLayout.astro` | `<head>`, fonts, icons, global styles |
| `src/app/pages.jsx` | The page list: key, label, title, icon, merges. Navigation, routing and titles read it |
| `src/app/useHashPage.js` | Hash routing; unknown or empty hashes go to the dashboard |
| `src/app/frame/AppFrame.jsx` | Background, scrolling stage, topbar slot, page slot |
| `src/app/frame/Topbar.jsx`, `TopbarNav.jsx` | The one topbar used by every page |
| `src/app/frame/PageOutlet.jsx` | Mounts the active page only |
| `src/app/frame/frame.css` | All frame and topbar sizing, with its spacing tokens at the top |
| `src/features/<page>/` | Page content and its state hooks |

### Adding a page

1. Add an entry to `PAGE_LIST` in `src/app/pages.jsx`.
2. Map the key to its component in `PAGE_VIEWS` in `src/app/frame/PageOutlet.jsx`.
3. Pass its props under the same key in `pageProps` in `src/DashboardApp.jsx`.

Pages style their own content only. Spacing around the page, the topbar and
its breakpoints belong to `frame.css`; a page never overrides them.
