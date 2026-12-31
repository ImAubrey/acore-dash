export const sameJson = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** `next`, or `previous` when both say the same, so that an unchanged answer redraws nothing. */
export const keepSame = (previous, next) => (sameJson(previous, next) ? previous : next);
