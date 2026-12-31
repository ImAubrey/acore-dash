// What the keys and the free space around a Select mean, apart from the DOM.

const MENU_GAP = 4;
const SCREEN_MARGIN = 8;
const MENU_MAX_HEIGHT = 360;
const MENU_COMFORT_HEIGHT = 220;

export const findOptionIndex = (options, value) => (
  options.findIndex((option) => String(option.value) === String(value ?? ''))
);

/** The next option that can be chosen from `index` on, in steps of `step`; stays put at the end. */
export const stepOption = (options, index, step) => {
  for (let next = index + step; next >= 0 && next < options.length; next += step) {
    if (!options[next].disabled) return next;
  }
  return index;
};

export const edgeOption = (options, last = false) => (
  last ? stepOption(options, options.length, -1) : stepOption(options, -1, 1)
);

/** The option that `typed` leads to: from the current one on for a longer text, after it for one letter. */
export const matchOption = (options, index, typed) => {
  const text = typed.toLowerCase();
  if (!text) return -1;
  const start = Math.max(0, index + (text.length === 1 ? 1 : 0));
  for (let offset = 0; offset < options.length; offset += 1) {
    const at = (start + offset) % options.length;
    const option = options[at];
    if (!option.disabled && String(option.label).toLowerCase().startsWith(text)) return at;
  }
  return -1;
};

/** Below the control when there is room, else on the roomier side; never past the edge of the screen. */
export const placeMenu = (anchor, menuWidth, screen) => {
  const below = screen.height - anchor.bottom - MENU_GAP - SCREEN_MARGIN;
  const above = anchor.top - MENU_GAP - SCREEN_MARGIN;
  const downwards = below >= MENU_COMFORT_HEIGHT || below >= above;
  const width = Math.min(Math.max(menuWidth, anchor.width), screen.width - 2 * SCREEN_MARGIN);
  return {
    left: Math.max(SCREEN_MARGIN, Math.min(anchor.left, screen.width - width - SCREEN_MARGIN)),
    minWidth: Math.min(anchor.width, width),
    maxHeight: Math.max(96, Math.min(MENU_MAX_HEIGHT, downwards ? below : above)),
    ...(downwards
      ? { top: anchor.bottom + MENU_GAP, bottom: 'auto' }
      : { top: 'auto', bottom: screen.height - anchor.top + MENU_GAP })
  };
};
