import { useMemo, useState } from 'react';
import { formatJson, formatJsonText, isFailedStatusText, isPlainObject } from '../../dashboardShared';
import { parseConfigJson } from '../common/configJson.js';
import { useDialogState } from '../common/useDialogState';
import { moveListItemByDrop } from '../common/useSortableRuleList';
import { useStableActions } from '../common/useStableActions';
import { CONFIG_SECTIONS } from './configSections';
import { CONFIG_TARGETS, getTargetItemLabel, getTargetItems, placeItem } from './configTargets';

/** Adding, editing, moving and deleting entries of the config, with the state of the two dialogs. */
export function useConfigItemEditor({ notify, sections, commitSection }) {
  const editDialog = useDialogState();
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [insertAfter, setInsertAfter] = useState(-1);
  const [saving, setSaving] = useState(false);
  const deleteDialog = useDialogState();
  const [deleting, setDeleting] = useState(false);

  const announce = (target, message, tone = 'success') => {
    notify({ channel: `config-${target}`, message, tone });
  };

  const isDraft = (target) => Boolean(CONFIG_SECTIONS[CONFIG_TARGETS[target].section].draft);

  const commit = (target, items) => {
    const { section, field } = CONFIG_TARGETS[target];
    return commitSection(section, { ...sections[section].value, [field]: items });
  };

  /** `options.index` is the entry to edit; a new entry starts from `options.template`. */
  const openRulesModal = (target, mode, { index = -1, template } = {}) => {
    const editing = mode === 'edit';
    const item = editing
      ? getTargetItems(sections, target)[index]
      : template || CONFIG_TARGETS[target].template;
    setText(formatJson(item || {}));
    setStatus('');
    setInsertAfter(editing ? index : -1);
    editDialog.show({ target, mode, index: editing ? index : -1 });
  };

  const closeRulesModal = () => {
    if (!saving) editDialog.hide();
  };

  const changeText = (value) => {
    setText(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
    setStatus('');
  };

  const formatText = async () => {
    try {
      const formatted = await formatJsonText(text);
      setText((current) => (current === text ? formatted : current));
      if (!isFailedStatusText(status)) setStatus('');
    } catch (err) {
      setStatus(`Invalid JSON5: ${err.message}`);
    }
  };

  const readItem = (target, others) => {
    const { name, validate } = CONFIG_TARGETS[target];
    let item;
    try {
      item = parseConfigJson(text);
    } catch (err) {
      throw new Error(`Invalid JSON5: ${err.message}`);
    }
    if (!isPlainObject(item)) throw new Error(`${name} must be a JSON object.`);
    return validate ? validate(item, others) : item;
  };

  const saveRulesModal = async () => {
    if (saving || !editDialog.data) return;
    const { target, index } = editDialog.data;
    const items = getTargetItems(sections, target);
    let item;
    try {
      if (index >= items.length) throw new Error(`${CONFIG_TARGETS[target].name} is no longer in the config.`);
      item = readItem(target, items.filter((_, position) => position !== index));
    } catch (err) {
      setStatus(err.message);
      return;
    }

    setSaving(true);
    if (!isDraft(target)) {
      setStatus('Saving...');
      announce(target, 'Saving config entry...', 'progress');
    }
    try {
      await commit(target, placeItem(items, item, { index, after: insertAfter }));
      setStatus('');
      announce(target, isDraft(target)
        ? `${CONFIG_TARGETS[target].name} saved locally. Hot reload core to apply.`
        : 'Saved to config. Hot reload core to apply.');
      editDialog.hide();
    } catch (err) {
      setStatus(`Save failed: ${err.message}`);
      announce(target, `Save failed: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const openDeleteConfirm = (target, index) => {
    const item = getTargetItems(sections, target)[index];
    if (deleting || item === undefined) return;
    deleteDialog.show({ target, index, label: getTargetItemLabel(target, item, index) });
  };

  const confirmDelete = async () => {
    if (deleting || deleteDialog.closing || !deleteDialog.data) return;
    const { target, index } = deleteDialog.data;
    const { name } = CONFIG_TARGETS[target];
    setDeleting(true);
    deleteDialog.hide();
    if (!isDraft(target)) announce(target, 'Deleting config entry...', 'progress');
    try {
      await commit(target, getTargetItems(sections, target).filter((_, position) => position !== index));
      announce(target, `${name} deleted${isDraft(target) ? ' locally' : ''}. Hot reload core to apply.`);
    } catch (err) {
      announce(target, `Delete failed: ${err.message}`, 'error');
    } finally {
      setDeleting(false);
    }
  };

  // Reordering and switching rules only touch browser drafts, so there is nothing to wait for.
  const reorder = (target) => (fromIndex, targetIndex, position = 'before') => {
    const result = moveListItemByDrop(getTargetItems(sections, target), fromIndex, targetIndex, position);
    if (result.changed) commit(target, result.items);
  };

  const toggleEnabled = (target) => (index, enabled) => {
    const rules = getTargetItems(sections, target);
    if (!isPlainObject(rules[index])) return;
    const { enable: _enable, ...rule } = rules[index];
    commit(target, rules.map((current, position) => (
      position === index ? (enabled ? rule : { ...rule, enable: false }) : current
    )));
  };

  // The open editor is drawn again only when something in it changed.
  const editorActions = useStableActions({ changeText, formatText, save: saveRulesModal, close: closeRulesModal });
  const itemEditor = useMemo(
    () => ({ ...editDialog, text, status, insertAfter, saving, setInsertAfter, ...editorActions }),
    [editDialog, text, status, insertAfter, saving]
  );

  return {
    itemEditor,
    deleteConfirm: { ...deleteDialog, busy: deleting, confirm: confirmDelete, close: deleteDialog.hide },
    openRulesModal,
    openDeleteConfirm,
    reorderRoutingRules: reorder('rule'),
    reorderFirewallRules: reorder('firewallRule'),
    reorderDynamicRules: reorder('dynamicRule'),
    toggleFirewallRuleEnabled: toggleEnabled('firewallRule'),
    toggleDynamicRuleEnabled: toggleEnabled('dynamicRule')
  };
}
