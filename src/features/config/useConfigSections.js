import { useRef } from 'react';
import { fetchJson } from '../../dashboardShared';
import { useServerState } from '../server/useServerState';
import { CONFIG_SECTIONS, createConfigSections, patchConfigSection } from './configSections';

const postJson = (url, body) => fetchJson(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

// What the core answers for an address it does not know.
const isUnknownAddress = (err) => /^404 page not found/i.test(err.message);

/**
 * The config sections of the current server. What was read is kept and shown
 * while it is read again, and it belongs to its server: after a switch every
 * section is empty and not ready, so no list can be saved to another server.
 */
export function useConfigSections({ apiBase, apiBaseRef, notify, markHotReloadPending }) {
  const [sections, update] = useServerState(apiBase, createConfigSections);
  // The last request or edit of each section; an older answer is dropped.
  const latest = useRef({});

  const patch = (name, base, change) => update(base, (known) => {
    const section = known[name];
    const next = patchConfigSection(section, typeof change === 'function' ? change(section) : change);
    return next === section ? known : { ...known, [name]: next };
  });

  /** Reads a section again. Returns false when that failed. */
  const loadSection = async (name, { base = apiBase, silent = false, force = false } = {}) => {
    if (!force && base === apiBase && sections[name].edited) return true;
    const { title, read, draft, optional } = CONFIG_SECTIONS[name];
    const request = {};
    latest.current[name] = request;
    const isCurrent = () => latest.current[name] === request && base === apiBaseRef.current;
    try {
      const resp = await fetchJson(`${base}/config/${name}`);
      if (!isCurrent()) return true;
      const value = read(resp);
      const stored = draft?.get(base);
      patch(name, base, {
        ...(stored ? draft.unpack(stored, value) : { value, baseline: value }),
        path: stored?.path || resp?.path || '',
        ready: true,
        missing: false,
        edited: false,
        error: '',
        hasDraft: Boolean(stored)
      });
      return true;
    } catch (err) {
      if (!isCurrent()) return true;
      const error = `${title} config load failed: ${err.message}`;
      const stored = draft?.get(base);
      if (optional && !stored && isUnknownAddress(err)) {
        patch(name, base, { missing: true, error: '' });
        return true;
      }
      patch(name, base, (section) => ({
        error,
        ...(stored ? {
          ...draft.unpack(stored, section.baseline),
          path: stored.path || section.path,
          ready: true,
          hasDraft: true
        } : {})
      }));
      if (!silent && !stored) notify({ channel: `${name}-config`, message: error, tone: 'error' });
      return false;
    }
  };

  /** The "Reload config" buttons: reads a section again and says when it is there. */
  const reloadSection = async (name) => {
    if (!await loadSection(name, { force: true })) return;
    notify({ channel: `${name}-config`, message: `${CONFIG_SECTIONS[name].title} config reloaded.`, tone: 'success' });
  };

  /** Shows an edit that is not saved yet; reading the section again leaves it alone. */
  const editSection = (name, change) => {
    latest.current[name] = {};
    patch(name, apiBase, (section) => ({ value: { ...section.value, ...change }, edited: true }));
  };

  /** Stores a section: as a browser draft where it has one, on the server otherwise. */
  const commitSection = async (name, value) => {
    const base = apiBase;
    const { title, body, draft } = CONFIG_SECTIONS[name];
    const { ready, baseline, path } = sections[name];
    if (!ready) throw new Error(`${title} config is not loaded yet.`);
    latest.current[name] = {};
    if (draft) {
      draft.save({ ...draft.pack(value, baseline), path }, base);
      patch(name, base, { value, hasDraft: true });
      return;
    }
    const resp = await postJson(`${base}/config/${name}`, { ...body(value), path: path || undefined });
    latest.current[name] = {};
    markHotReloadPending('all', base);
    patch(name, base, { value, baseline: value, path: resp?.path || path, edited: false });
  };

  /** Writes the browser draft of a section to the server, before a reload applies it. */
  const uploadDraft = async (name, base = apiBase) => {
    const { body, draft, empty } = CONFIG_SECTIONS[name];
    const stored = draft.get(base);
    if (!stored) return;
    const { value } = draft.unpack(stored, empty);
    await postJson(`${base}/config/${name}`, { ...body(value), path: stored.path || undefined });
    markHotReloadPending('all', base);
    // Edits made while this one was on its way stay a draft.
    if (JSON.stringify(draft.get(base)) !== JSON.stringify(stored)) {
      patch(name, base, { baseline: value });
      return;
    }
    draft.save(null, base);
    latest.current[name] = {};
    patch(name, base, { value, baseline: value, hasDraft: false });
  };

  const discardDraft = async (name) => {
    const { title, draft } = CONFIG_SECTIONS[name];
    const label = `Discarded local ${title.toLowerCase()} edits`;
    draft.save(null, apiBase);
    patch(name, apiBase, { hasDraft: false });
    const loaded = await loadSection(name, { silent: true, force: true });
    notify({
      channel: `${name}-config`,
      message: loaded ? `${label}.` : `${label}, but reading the config again failed.`,
      tone: loaded ? 'success' : 'error'
    });
  };

  return { sections, loadSection, reloadSection, editSection, commitSection, uploadDraft, discardDraft };
}
