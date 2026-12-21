// The one list of dashboard pages. Navigation, the topbar, hash routing and
// the page outlet all read from here, so adding or renaming a page is a
// one-line change instead of edits in five files.

const PAGE_LIST = [
  {
    key: 'access-history',
    label: 'History',
    title: 'Access history',
    zh: { label: '访问历史', title: '访问历史' },
    icon: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v4l2.5 2.5" />
      </>
    )
  },
  {
    key: 'dashboard',
    label: 'Dashboard',
    title: 'Operational heartbeat',
    icon: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="4" rx="1.2" />
        <rect x="14" y="10" width="7" height="11" rx="1.5" />
        <rect x="3" y="13" width="7" height="8" rx="1.5" />
      </>
    )
  },
  {
    key: 'connections',
    label: 'Connections',
    title: 'Live connection intelligence',
    icon: (
      <>
        <path d="M8 7h6" />
        <path d="M10 5l-2 2 2 2" />
        <path d="M16 17h-6" />
        <path d="M14 15l2 2-2 2" />
        <path d="M7 17a5 5 0 0 1 0-10" />
        <path d="M17 7a5 5 0 0 1 0 10" />
      </>
    )
  },
  {
    key: 'nodes',
    label: 'Nodes',
    title: 'Outbound steering',
    icon: (
      <>
        <circle cx="5" cy="6" r="2.5" />
        <circle cx="19" cy="6" r="2.5" />
        <circle cx="12" cy="18" r="2.5" />
        <path d="M7 7.4l3.2 7.2" />
        <path d="M17 7.4l-3.2 7.2" />
        <path d="M7.6 6h8.8" />
      </>
    )
  },
  {
    key: 'rules',
    label: 'Rules',
    title: 'Routing rule browser',
    icon: (
      <>
        <path d="M4 6h16" />
        <path d="M4 12h10" />
        <path d="M4 18h7" />
        <circle cx="17.5" cy="12" r="2.2" />
        <circle cx="14.5" cy="18" r="2.2" />
      </>
    )
  },
  {
    key: 'firewall',
    label: 'Firewall',
    title: 'Firewall rule browser',
    // Wide screens show the firewall beside the routing rules; #/firewall then opens that shared page.
    mergedInto: 'rules',
    icon: (
      <>
        <path d="M12 3l7 3v5c0 4.4-2.8 8.2-7 10-4.2-1.8-7-5.6-7-10V6l7-3Z" />
        <path d="M9 12h6" />
        <path d="M12 9v6" />
      </>
    )
  },
  {
    key: 'subscriptions',
    label: 'Subscriptions',
    title: 'Subscription updates',
    icon: (
      <>
        <path d="M4 18a8 8 0 0 1 16 0" />
        <path d="M7 18a5 5 0 0 1 10 0" />
        <path d="M10 18a2 2 0 0 1 4 0" />
        <circle cx="12" cy="7" r="2.5" />
      </>
    )
  },
  {
    key: 'inbounds',
    label: 'Inbounds',
    title: 'Inbound configuration',
    icon: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 9h8" />
        <path d="M8 13h8" />
        <path d="M8 17h5" />
      </>
    )
  },
  {
    key: 'logs',
    label: 'Logs',
    title: 'Streaming logs',
    icon: (
      <>
        <path d="M6 5h12" />
        <path d="M6 10h12" />
        <path d="M6 15h8" />
        <path d="M6 19h5" />
        <path d="M17 15l2 2-2 2" />
      </>
    )
  },
  {
    key: 'settings',
    label: 'Settings',
    title: 'Acore control plane',
    icon: (
      <>
        <circle cx="12" cy="12" r="2.8" />
        <path d="M19 12a7 7 0 0 0-.1-1l2-1.6-2-3.4-2.4 1a7.3 7.3 0 0 0-1.7-1l-.3-2.6h-4l-.3 2.6a7.3 7.3 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.3 7.3 0 0 0 1.7 1l.3 2.6h4l.3-2.6a7.3 7.3 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6c.1-.3.1-.7.1-1Z" />
      </>
    )
  }
];

export const DEFAULT_PAGE = 'dashboard';

const PAGE_BY_KEY = new Map(PAGE_LIST.map((page) => [page.key, page]));

/** Page metadata keyed by page, for code that only needs labels and titles. */
export const PAGES = Object.fromEntries(
  PAGE_LIST.map(({ key, label, title }) => [key, { label, title }])
);

export function isPageKey(key) {
  return PAGE_BY_KEY.has(key);
}

export function pageHref(key) {
  return `#/${key}`;
}

/** Returns the page named by a location hash such as "#/connections", or null. */
export function readPageFromHash(hash) {
  const key = String(hash || '').replace(/^#\/?/, '').split(/[/?]/)[0];
  return isPageKey(key) ? key : null;
}

/** Pages shown in navigation, with labels resolved for the UI language and layout. */
export function getVisiblePages({ uiLanguage = 'en', rulesFirewallCombined = false } = {}) {
  return PAGE_LIST
    .filter((page) => !(rulesFirewallCombined && page.mergedInto))
    .map((page) => {
      const localized = uiLanguage === 'zh' ? page.zh : null;
      return {
        key: page.key,
        label: localized?.label || page.label,
        title: localized?.title || page.title
      };
    });
}

/** The page that is actually rendered for a route, after merges such as firewall into rules. */
export function resolveDisplayPage(key, { rulesFirewallCombined = false } = {}) {
  const page = PAGE_BY_KEY.get(key);
  if (!page) return DEFAULT_PAGE;
  return rulesFirewallCombined && page.mergedInto ? page.mergedInto : page.key;
}

export function PageIcon({ pageKey }) {
  const icon = PAGE_BY_KEY.get(pageKey)?.icon || PAGE_BY_KEY.get('access-history').icon;
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icon}
    </svg>
  );
}
