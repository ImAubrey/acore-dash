import { formatProtocolDefinition } from './protocolDefinitions.js';

export const emptyProtocolState = { snapshot: null, texts: [], selected: 0, busy: '', error: null, notice: '', dirty: false };

export function protocolEditorReducer(state, action) {
  switch (action.type) {
    case 'busy': return { ...state, busy: action.value, error: null, notice: '' };
    case 'loaded': return { ...state, snapshot: action.data, texts: action.data.definitions.map(formatProtocolDefinition), selected: 0, dirty: false, busy: '', error: null, notice: action.saved ? 'saved' : '' };
    case 'error': return { ...state, busy: '', error: action.error, notice: '' };
    case 'validated': return { ...state, busy: '', error: null, notice: 'validated' };
    case 'select': return { ...state, selected: action.index };
    case 'edit': {
      if (action.expectedText !== undefined && state.texts[action.index] !== action.expectedText) return state;
      const texts = state.texts.map((text, index) => index === action.index ? action.text : text);
      return { ...state, texts, dirty: JSON.stringify(texts) !== JSON.stringify(state.snapshot?.definitions.map(formatProtocolDefinition) || []), error: null, notice: '' };
    }
    case 'add': return { ...state, texts: [...state.texts, formatProtocolDefinition(action.definition)], selected: state.texts.length, dirty: true, error: null, notice: '' };
    case 'delete': {
      const texts = state.texts.filter((_, index) => index !== action.index);
      return { ...state, texts, selected: Math.max(0, Math.min(state.selected, texts.length - 1)), dirty: JSON.stringify(texts) !== JSON.stringify(state.snapshot?.definitions.map(formatProtocolDefinition) || []), error: null, notice: '' };
    }
    case 'discard': return { ...state, texts: (state.snapshot?.definitions || []).map(formatProtocolDefinition), selected: 0, dirty: false, error: null, notice: '' };
    default: return state;
  }
}
