import { formatProtocolDefinition } from './protocolDefinitions.js';

export const emptyProtocolState = { snapshot: null, texts: [], busy: '', error: null, dirty: false };

/** The definitions as the core has them, as the texts the editor starts from. */
export const getSavedTexts = (snapshot) => (snapshot?.definitions || []).map(formatProtocolDefinition);

const withTexts = (state, texts) => ({
  ...state,
  texts,
  dirty: JSON.stringify(texts) !== JSON.stringify(getSavedTexts(state.snapshot)),
  error: null
});

export function protocolEditorReducer(state, action) {
  switch (action.type) {
    case 'busy': return { ...state, busy: action.value, error: null };
    case 'loaded': return { snapshot: action.data, texts: getSavedTexts(action.data), busy: '', error: null, dirty: false };
    case 'error': return { ...state, busy: '', error: action.error };
    case 'edit': return withTexts(state, action.texts);
    case 'discard': return withTexts(state, getSavedTexts(state.snapshot));
    default: return state;
  }
}
