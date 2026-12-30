const EDITABLE = ['Observatory', 'log', 'metrics', 'stats'];
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function toMainEditorSections(root) {
  if (!isObject(root)) throw new Error('Invalid main configuration response.');
  const sections = {};
  for (const name of EDITABLE) {
    const value = name === 'Observatory' ? root.observatory ?? root.Observatory : root[name];
    if (isObject(value)) sections[name] = value;
  }
  return sections;
}

function sameJson(left, right) {
  if (left === right) return true;
  if (Array.isArray(left)) {
    return Array.isArray(right) && left.length === right.length &&
      left.every((item, index) => sameJson(item, right[index]));
  }
  if (!isObject(left) || !isObject(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every(key => Object.hasOwn(right, key) && sameJson(left[key], right[key]));
}

// The API replaces whole sections. Omission leaves the server's section alone,
// while an explicit empty object is a real edit (for example, enabling stats).
export function mainConfigUpdate(loaded, owner, edited) {
  if (!loaded || loaded.owner !== owner) throw new Error('Reload this panel’s main config first.');
  if (!isObject(edited)) throw new Error('main must be a JSON object.');
  const main = {};
  for (const [name, value] of Object.entries(edited)) {
    if (!EDITABLE.includes(name)) throw new Error('Only ' + EDITABLE.join(', ') + ' are editable here.');
    if (!isObject(value)) throw new Error(name + ' must be a JSON object.');
    if (sameJson(loaded.sections[name], value)) continue;
    if (name === 'metrics') {
      const { tag = '', listen = '' } = value;
      if (typeof tag !== 'string' || typeof listen !== 'string' || !(tag.trim() || listen.trim())) {
        throw new Error('metrics requires a tag or listen address.');
      }
    }
    main[name === 'Observatory' ? 'observatory' : name] = value;
  }
  if (!Object.keys(main).length) return null;
  return {
    body: { main, path: loaded.path || undefined },
    sections: { ...loaded.sections, ...edited }
  };
}
