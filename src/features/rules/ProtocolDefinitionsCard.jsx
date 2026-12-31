import { useMemo } from 'react';
import { joinClassNames } from '../common/classNames.js';
import { EntityActions } from '../common/EntityCard';
import { DraftUndoButton, EmptyState, HeaderSearchInput, SectionList } from '../common/panelPrimitives';
import { useDialogState } from '../common/useDialogState';
import { useListSearch } from '../common/useListSearch';
import { getRuleOrderChanges, moveListItemByDrop, useSortableRuleList } from '../common/useSortableRuleList';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { describeProtocolError, describeProtocolRules, readProtocolDefinition } from './protocolDefinitions';
import { useProtocolDefinitions } from './ProtocolDefinitionsContext';
import { getSavedTexts } from './protocolEditorState';
import { ProtocolEditorDialog } from './ProtocolEditorDialog';
import { RuleColumn, RuleRow, RuleSummary } from './RuleRow';

export function ProtocolDefinitionsCard({ openInfoModal }) {
  const editor = useProtocolDefinitions();
  if (!editor) return null;
  return <ProtocolDefinitionsEditor key={editor.scope} editor={editor} openInfoModal={openInfoModal} />;
}

/** What a definition looks at: its networks and how many rules it has. */
function DefinitionFacts({ definition, t }) {
  const { networks, count } = describeProtocolRules(definition);
  return (
    <>
      {networks.map((network) => <span key={network} className="routing-protocol-chip">{network}</span>)}
      {count > 0 ? <span className="meta-pill">{t(`${count} ${count === 1 ? 'rule' : 'rules'}`, `${count} 条规则`)}</span> : null}
    </>
  );
}

/** A definition that can only be looked at. */
function ReadOnlyRow({ index, name, title, definition, openInfoModal, t, children }) {
  return (
    <div className="rule-item">
      <RuleSummary
        lead={<span className="rule-index">{index + 1}</span>}
        title={title}
        titleText={name}
        actions={definition ? <EntityActions label={name} onInfo={() => openInfoModal(name, definition)} /> : null}
      >
        {children}
        <DefinitionFacts definition={definition} t={t} />
      </RuleSummary>
    </div>
  );
}

function CustomDefinitions({ editor, openInfoModal, t }) {
  const { snapshot, texts, dirty, busy, error, parsed, dispatch, perform, validate } = editor;
  const editDialog = useDialogState();
  const deleteDialog = useDialogState();
  const discardDialog = useDialogState();
  const items = useMemo(() => texts.map((text) => ({ text, definition: readProtocolDefinition(text) })), [texts]);
  const search = useListSearch(items);
  const saved = useMemo(() => getSavedTexts(snapshot), [snapshot]);
  const orderChanges = useMemo(() => getRuleOrderChanges(texts, saved, dirty), [texts, saved, dirty]);
  const edit = (next) => dispatch({ type: 'edit', texts: next });
  const sortable = useSortableRuleList({
    onReorder: (from, target, position) => {
      const moved = moveListItemByDrop(texts, from, target, position);
      if (moved.changed) edit(moved.items);
    }
  });
  const writable = Boolean(snapshot?.writable);
  const locked = !writable || Boolean(busy);
  const waiting = dirty || Boolean(snapshot?.pending);
  const errorText = error ? describeProtocolError(error, t) : '';

  const renderState = ({ text, definition }) => {
    if (!saved.includes(text)) return <span className="meta-pill warning-pill">{t('Unsaved', '未保存')}</span>;
    const active = snapshot.enabled && snapshot.active.includes(definition?.protocol);
    return (
      <span className={joinClassNames('meta-pill firewall-action-pill', active && 'speed')}>
        {active ? t('Active', '已启用') : t('Not active', '未启用')}
      </span>
    );
  };

  return (
    <div className="group-card" aria-busy={Boolean(busy)}>
      <div className="group-header">
        <div className="rule-list-title">
          <h3>{t('Custom protocols', '自定义协议')}</h3>
          <span className="rule-count" aria-live="polite">
            {search.searching ? `${search.entries.length} / ` : ''}{texts.length}
          </span>
          {snapshot && !writable ? <span className="pill">{t('Read only', '只读')}</span> : null}
        </div>
        <div className="group-actions">
          <DraftUndoButton
            section={{ hasDraft: dirty }}
            onDiscard={() => discardDialog.show({ reload: false })}
            title={t('Discard unsaved protocol definitions', '放弃未保存的协议定义')}
          />
          <button className="primary" type="button" disabled={locked} onClick={() => editDialog.show({ index: -1 })}>
            {t('Add protocol', '新增协议')}
          </button>
          {writable && waiting ? (
            <button className="primary" type="button" disabled={locked || Boolean(parsed.error)} onClick={() => perform('save')}>
              {busy === 'save' ? t('Saving…', '保存中…') : t('Save & apply', '保存并应用')}
            </button>
          ) : null}
        </div>
      </div>
      <div className="rule-list-tools">
        <HeaderSearchInput
          value={search.query}
          setValue={search.setQuery}
          placeholder={t('Search custom protocols...', '搜索自定义协议…')}
          ariaLabel={t('Search custom protocols', '搜索自定义协议')}
        />
        <button
          className="ghost"
          type="button"
          disabled={Boolean(busy)}
          onClick={() => (dirty ? discardDialog.show({ reload: true }) : perform('load'))}
        >
          {busy === 'load' ? t('Loading…', '加载中…') : t('Reload config', '重新加载配置')}
        </button>
      </div>
      {snapshot && errorText ? <p className="form-error" role="alert">{errorText}</p> : null}
      {parsed.error ? <p className="form-error" role="alert">{parsed.error}</p> : null}
      {snapshot?.pending ? (
        <p className="form-note">{t('The file has external changes that are not active yet.', '文件有尚未生效的外部修改。')}</p>
      ) : null}
      {snapshot && !snapshot.enabled && texts.length > 0 ? (
        <p className="form-note">{t('Custom detection is off. Add custom to sniffer.protocols and remove it from excludeProtocols.', '自定义识别未启用：在 sniffer.protocols 中加入 custom，并从 excludeProtocols 移除。')}</p>
      ) : null}
      <RuleColumn label={t('Custom protocols', '自定义协议')}>
        <SectionList
          section={{ ready: Boolean(snapshot), error: errorText }}
          onRetry={() => perform('load')}
          isEmpty={texts.length === 0}
          empty={t('No custom protocols.', '还没有自定义协议。')}
        >
          {search.entries.length === 0 ? <EmptyState message={t('No matching protocols.', '没有匹配的协议。')} /> : (
            <div className="entity-list protocol-list">
              {search.entries.map(({ item, index }) => {
                const name = String(item.definition?.protocol || t(`Draft ${index + 1}`, `草稿 ${index + 1}`));
                if (!writable) {
                  return (
                    <ReadOnlyRow
                      key={index}
                      index={index}
                      name={name}
                      title={search.highlight(name)}
                      definition={item.definition}
                      openInfoModal={openInfoModal}
                      t={t}
                    >
                      {renderState(item)}
                    </ReadOnlyRow>
                  );
                }
                return (
                  <RuleRow
                    key={index}
                    sortable={sortable}
                    index={index}
                    label="protocol definition"
                    title={search.highlight(name)}
                    titleText={name}
                    orderChange={orderChanges.get(index)}
                    disabled={locked}
                    onDelete={() => deleteDialog.show({ index, name })}
                    onEdit={() => editDialog.show({ index })}
                  >
                    {renderState(item)}
                    <DefinitionFacts definition={item.definition} t={t} />
                  </RuleRow>
                );
              })}
            </div>
          )}
        </SectionList>
      </RuleColumn>
      {editDialog.visible ? (
        <ProtocolEditorDialog
          index={editDialog.data.index}
          closing={editDialog.closing}
          texts={texts}
          builtins={snapshot.builtins}
          t={t}
          onValidate={validate}
          onSave={(next) => {
            edit(next);
            editDialog.hide();
          }}
          onClose={editDialog.hide}
        />
      ) : null}
      <ConfirmDialog
        title={t(`Delete ${deleteDialog.data?.name}?`, `删除 ${deleteDialog.data?.name}？`)}
        message={t('Check the rules that name it. Save & apply to take effect.', '请检查引用它的规则。保存并应用后生效。')}
        confirmLabel={t('Delete', '删除')}
        state={{
          ...deleteDialog,
          close: deleteDialog.hide,
          confirm: () => {
            if (deleteDialog.closing) return;
            edit(texts.filter((_, position) => position !== deleteDialog.data.index));
            deleteDialog.hide();
          }
        }}
      />
      <ConfirmDialog
        title={t('Discard unsaved changes?', '放弃未保存的修改？')}
        message={t('The protocol definitions go back to what the core has.', '协议定义将恢复为内核当前的内容。')}
        confirmLabel={t('Discard', '放弃')}
        state={{
          ...discardDialog,
          close: discardDialog.hide,
          confirm: () => {
            if (discardDialog.closing) return;
            if (discardDialog.data.reload) perform('load');
            else dispatch({ type: 'discard' });
            discardDialog.hide();
          }
        }}
      />
    </div>
  );
}

function BuiltinProtocols({ snapshot, openInfoModal, t }) {
  const items = useMemo(() => {
    const definitions = new Map((snapshot.builtinDefinitions || []).map((definition) => [definition.protocol, definition]));
    return snapshot.builtins.map((name) => ({ name, definition: definitions.get(name) }));
  }, [snapshot]);
  const search = useListSearch(items);
  return (
    <div className="group-card">
      <div className="group-header">
        <div className="rule-list-title">
          <h3>{t('Built-in protocols', '内置协议')}</h3>
          <span className="rule-count" aria-live="polite">
            {search.searching ? `${search.entries.length} / ` : ''}{items.length}
          </span>
        </div>
      </div>
      <div className="rule-list-tools">
        <HeaderSearchInput
          value={search.query}
          setValue={search.setQuery}
          placeholder={t('Search built-in protocols...', '搜索内置协议…')}
          ariaLabel={t('Search built-in protocols', '搜索内置协议')}
        />
      </div>
      <RuleColumn label={t('Built-in protocols', '内置协议')}>
        {search.entries.length === 0 ? <EmptyState message={t('No matching protocols.', '没有匹配的协议。')} /> : (
          <div className="entity-list protocol-list">
            {search.entries.map(({ item: { name, definition }, index }) => (
              <ReadOnlyRow
                key={name}
                index={index}
                name={name}
                title={search.highlight(name)}
                definition={definition}
                openInfoModal={openInfoModal}
                t={t}
              />
            ))}
          </div>
        )}
      </RuleColumn>
    </div>
  );
}

/** The protocols the core tells apart: the ones defined here and its own, as two lists. */
export function ProtocolDefinitionsEditor({ editor, openInfoModal }) {
  const zh = editor.uiLanguage?.startsWith('zh');
  const t = (en, cn) => (zh ? cn : en);
  return (
    <div className="section-grid">
      <CustomDefinitions editor={editor} openInfoModal={openInfoModal} t={t} />
      {editor.snapshot ? <BuiltinProtocols snapshot={editor.snapshot} openInfoModal={openInfoModal} t={t} /> : null}
    </div>
  );
}
