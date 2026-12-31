import { CONFIG_SECTIONS } from '../config/configSections';

const { body, empty } = CONFIG_SECTIONS.subscription;

// The switch of an entry is stored only when it is off.
const toggleEnabled = (entry) => {
  const { enabled, ...rest } = entry || {};
  return enabled === false ? rest : { ...rest, enabled: false };
};

/** Saving, clearing and switching parts of the subscription block. */
export function useSubscriptionActions({ section, commitSection, notify }) {
  const announce = (message, tone = 'success') => {
    notify({ channel: 'subscription-config', message, tone });
  };

  const store = async (value, { start, done, failed }) => {
    announce(start, 'progress');
    try {
      await commitSection('subscription', value);
      announce(done);
    } catch (err) {
      announce(`${failed}: ${err.message}`, 'error');
    }
  };

  const save = (value) => {
    if (!body(value).subscription) {
      announce('Nothing to save: the subscription block is empty.', 'info');
      return undefined;
    }
    return store(value, {
      start: 'Saving subscription config...',
      done: 'Subscription config saved. Hot reload core to apply.',
      failed: 'Subscription save failed'
    });
  };

  return {
    saveSubscriptions: () => save(section.value),
    clearSubscriptions: () => store(empty, {
      start: 'Clearing subscription config...',
      done: 'Subscription config cleared. Hot reload core to apply.',
      failed: 'Subscription clear failed'
    }),
    toggleSubscription: (field, index) => save({
      ...section.value,
      [field]: section.value[field].map((entry, position) => (position === index ? toggleEnabled(entry) : entry))
    })
  };
}
