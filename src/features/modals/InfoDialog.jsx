import { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { EditorView } from '@codemirror/view';
import { githubLight } from '@uiw/codemirror-theme-github';
import { Dialog } from '../common/Dialog';

const READ_ONLY_JSON = [
  json(),
  EditorView.lineWrapping,
  EditorView.editable.of(false),
  EditorView.theme({
    '&.cm-focused .cm-cursor, & .cm-cursor': {
      display: 'none'
    },
    '& .cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
      backgroundColor: 'transparent'
    },
    '& .cm-activeLine, & .cm-activeLineGutter': {
      backgroundColor: 'transparent'
    }
  })
];

/** What the server reported about one entry, as JSON to read and copy. */
export function InfoDialog({ info }) {
  const text = info.data?.text || '';
  const viewer = useMemo(() => (
    <CodeMirror value={text} minHeight="360px" theme={githubLight} extensions={READ_ONLY_JSON} aria-label="Info JSON" />
  ), [text]);
  if (!info.visible) return null;
  return (
    <Dialog
      title={info.data?.title}
      description="Full payload snapshot (read-only)."
      closing={info.closing}
      dismissible
      onClose={info.hide}
      status={info.status}
      actions={<button className="ghost" type="button" onClick={info.copy}>Copy</button>}
    >
      <div className="code-editor">{viewer}</div>
    </Dialog>
  );
}
