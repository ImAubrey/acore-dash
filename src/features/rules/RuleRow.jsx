import { joinClassNames } from '../common/classNames.js';
import { EntityActions } from '../common/EntityCard';

/**
 * One rule in a list that is sorted by dragging, for routing and firewall
 * rules alike. `sortable` comes from useSortableRuleList, `orderChange` is the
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
  onDelete,
  onEdit
}) {
  const { className, ...rowProps } = sortable.getRowProps(index);
  return (
    <div {...rowProps} className={joinClassNames('rule-item', className)} data-rule-index={index} tabIndex={-1}>
      <div className="rule-summary">
        <div className="rule-main">
          <div className="rule-title">
            <span {...sortable.getHandleProps(index, label, { moved: Boolean(orderChange) })}>{index + 1}</span>
            {beforeTitle}
            {orderChange ? <span className="rule-index-change" title="Unsaved order change">{orderChange}</span> : null}
            <h4 className="mono" title={titleText}>{title}</h4>
            {children}
          </div>
          {notes}
        </div>
        <EntityActions label={`${label} ${index + 1}`} onDelete={onDelete} onEdit={onEdit} />
      </div>
    </div>
  );
}
