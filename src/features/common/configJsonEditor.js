import { json5Language } from 'codemirror-json5';
import { linter, lintGutter } from '@codemirror/lint';
import { EditorView } from '@codemirror/view';
import { parseConfigJson } from './configJson.js';

export function configJsonLinter(view) {
  try {
    parseConfigJson(view.state.doc.toString());
    return [];
  } catch (error) {
    const doc = view.state.doc;
    const line = doc.line(Math.max(1, Math.min(error.lineNumber || 1, doc.lines)));
    const from = Math.min(line.to, line.from + Math.max(0, (error.columnNumber || 1) - 1));
    return [{ from, to: Math.min(from + 1, doc.length), severity: 'error', message: error.message }];
  }
}

export const CONFIG_JSON5_EXTENSIONS = [
  json5Language, lintGutter(), linter(configJsonLinter), EditorView.lineWrapping
];
