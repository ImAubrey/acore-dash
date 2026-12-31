import CodeMirror from '@uiw/react-codemirror';
import { githubLight } from '@uiw/codemirror-theme-github';
import { setEditorModePreference } from '../../dashboardShared';
import { CONFIG_JSON5_EXTENSIONS } from './configJsonEditor.js';

/** A choice between a few views, one of which is always on. */
export function ViewToggle({ label, options, value, onChange, disabled = false }) {
  return (
    <div className="view-toggle" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled || option.disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Head of an editor with a form and a JSON5 side. The side in use is
 * remembered per `kind` of entry.
 */
export function EditorToolbar({ kind, mode, onChange, description, formDisabled = false, disabled = false }) {
  return (
    <div className="editor-toolbar">
      <div>
        <strong>{mode === 'visual' ? 'Visual editor' : 'Advanced JSON5'}</strong>
        {description ? <small>{description}</small> : null}
      </div>
      <ViewToggle
        label="Editor mode"
        value={mode}
        disabled={disabled}
        options={[
          { value: 'visual', label: 'Visual', disabled: formDisabled },
          { value: 'advanced', label: 'Advanced JSON5' }
        ]}
        onChange={(next) => {
          setEditorModePreference(kind, next);
          onChange(next);
        }}
      />
    </div>
  );
}

/** The one JSON5 text editor, with what is wrong with its text, or else `note`, below it. */
export function Json5Editor({ value, onChange, label, error = '', note = '', minHeight = '320px', disabled = false }) {
  return (
    <div className="code-editor">
      <CodeMirror
        value={value}
        minHeight={minHeight}
        theme={githubLight}
        extensions={CONFIG_JSON5_EXTENSIONS}
        editable={!disabled}
        onChange={onChange}
        aria-label={label}
      />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {note && !error ? <p className="form-valid">{note}</p> : null}
    </div>
  );
}
