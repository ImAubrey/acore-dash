import { joinClassNames } from '../common/classNames.js';
import { EntityActions } from '../common/EntityCard';
import { ScrollArea } from '../common/ScrollArea';

/** A column of a shared page scrolls on its own; alone it scrolls with the page. */
export function RuleColumn({ separate = true, label, children }) {
  return separate ? <ScrollArea className="rule-column" ariaLabel={label}>{children}</ScrollArea> : children;
}

/** Switches one rule of the config on or off. */
export function RuleEnableToggle({ label, index, enabled, onToggle }) {
  const action = enabled ? 'Disable' : 'Enable';
  return (
    <label className="rule-enable-toggle" title={`${action} ${label}`}>
      <input
        type="checkbox"
        checked={enabled}
        aria-label={`${action} ${label} ${index + 1}`}
        onChange={(event) => onToggle(index, event.target.checked)}
      />
      <span className="rule-enable-slider" aria-hidden="true">
        <span className="rule-enable-slider-thumb" />
      </span>
    </label>
  );
}

/** The text of a rule row: a title line and the notes below it. */
export function RuleSummary({ lead, title, titleText, children, notes, actions }) {
  return (
    <div className="rule-summary">
      <div className="rule-main">
        <div className="rule-title">
          {lead}
          <h4 className="mono" title={titleText}>{title}</h4>
          {children}
        </div>
        {notes}
      </div>
      {actions}
    </div>
  );
}

/**
 * One rule in a list that is sorted by dragging, for routing, firewall and
 * dynamic rules alike. `sortable` comes from useSortableRuleList, `orderChange` is the
 * unsaved move of this rule ("3->1"). `children` follow the title on its line.
 */
export function RuleRow({
  sortable,
  index,
  label,
  title,
  titleText,
  orderChange = '',
  beforeTitle,
  children,
  notes,
  disabled = false,
  onDelete,
  onEdit
}) {
  const { className, ...rowProps } = sortable.getRowProps(index);
  return (
    <div {...rowProps} className={joinClassNames('rule-item', className)} data-rule-index={index} tabIndex={-1}>
      <RuleSummary
        lead={(
          <>
            <span {...sortable.getHandleProps(index, label, { moved: Boolean(orderChange), disabled })}>{index + 1}</span>
            {beforeTitle}
            {orderChange ? <span className="rule-index-change" title="Unsaved order change">{orderChange}</span> : null}
          </>
        )}
        title={title}
        titleText={titleText}
        notes={notes}
        actions={<EntityActions label={`${label} ${index + 1}`} disabled={disabled} onDelete={onDelete} onEdit={onEdit} />}
      >
        {children}
      </RuleSummary>
    </div>
  );
}
