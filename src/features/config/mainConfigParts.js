import { isPlainObject, toDnsEditorSection } from '../../dashboardShared';
import { mainConfigUpdate, toMainEditorSections } from '../settings/mainConfig.js';

// The two texts that are edited out of the main config. `read` takes a part
// from the config, `missing` says when the server has none, and `update` turns
// the edited text into the request that saves it, or null without a change.
export const MAIN_CONFIG_PARTS = {
  main: {
    channel: 'main-config',
    title: 'Main config',
    reloadTarget: 'all',
    applyHint: 'Hot reload or restart core to apply.',
    read: (resp) => toMainEditorSections(resp?.main),
    missing: (resp) => (resp?.foundMain === false ? 'Main config was not found.' : ''),
    update: (loaded, owner, edited) => {
      const update = mainConfigUpdate(loaded, owner, edited);
      return update && { body: update.body, value: update.sections };
    }
  },
  dns: {
    channel: 'dns-config',
    title: 'DNS config',
    reloadTarget: 'dns',
    applyHint: 'Hot reload core to apply.',
    read: (resp) => toDnsEditorSection(isPlainObject(resp?.main) ? resp.main : {}),
    missing: (resp) => (resp?.main?.dns || resp?.main?.DNS ? '' : 'DNS section was not found; saving will create it.'),
    update: (loaded, _owner, edited) => {
      if (!isPlainObject(edited)) throw new Error('dns must be a JSON object.');
      return { body: { main: { dns: edited }, path: loaded.path || undefined }, value: edited };
    }
  }
};
