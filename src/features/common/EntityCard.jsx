import { CONNECTION_ACTIVITY_SCALE, formatRate, getRateActivity } from '../../dashboardShared';
import {
  ConnectionsIcon,
  DownloadIcon,
  EditIcon,
  InfoIcon,
  TrashIcon,
  UploadIcon
} from '../connections/actionIcons';
import { formatConnectionCount } from './formatConnectionCount';
import { joinClassNames } from './classNames.js';

/** The buttons at the end of a row. `label` names the row for screen readers. */
export function EntityActions({ label, disabled = false, onInfo, onDelete, onEdit, children }) {
  return (
    <div className="entity-actions">
      {children}
      {onInfo ? (
        <button className="action-icon-button" type="button" title="Info" aria-label={`Info for ${label}`} onClick={onInfo}>
          <InfoIcon />
        </button>
      ) : null}
      {onDelete ? (
        <button
          className="action-icon-button action-icon-danger"
          type="button"
          title="Delete"
          aria-label={`Delete ${label}`}
          disabled={disabled}
          onClick={onDelete}
        >
          <TrashIcon />
        </button>
      ) : null}
      {onEdit ? (
        <button
          className="action-icon-button action-icon-edit"
          type="button"
          title="Edit"
          aria-label={`Edit ${label}`}
          disabled={disabled}
          onClick={onEdit}
        >
          <EditIcon />
        </button>
      ) : null}
    </div>
  );
}

/** Connections and rates of one tag, over a bar that grows with its activity. */
export function TrafficBadge({ stats }) {
  const { connections = 0, uploadRate = 0, downloadRate = 0 } = stats || {};
  const upload = formatRate(uploadRate);
  const download = formatRate(downloadRate);
  const activity = getRateActivity({ upload: uploadRate, download: downloadRate }, CONNECTION_ACTIVITY_SCALE, connections);
  return (
    <span
      className="traffic-badge"
      style={{ '--activity': String(activity) }}
      title={`${connections} connections | Upload ${upload} | Download ${download}`}
    >
      <span><ConnectionsIcon />{formatConnectionCount(connections)}</span>
      <span className="is-upload"><UploadIcon />{upload}</span>
      <span className="is-download"><DownloadIcon />{download}</span>
    </span>
  );
}

/**
 * One row of a list of things that can be edited. `children` are the lines
 * below its title, `wide` lines take the whole width below the buttons too,
 * `tags` are short facts (a text, or `{ text, title, className }`), `actions`
 * its buttons. `handle` turns the number into a drag handle.
 */
export function EntityCard({
  index,
  handle,
  title,
  badge,
  titleExtra,
  tags = [],
  actions,
  wide,
  children,
  className,
  ...rowProps
}) {
  const facts = tags.filter(Boolean).map((tag) => (typeof tag === 'string' ? { text: tag } : tag));
  return (
    <div {...rowProps} className={joinClassNames('entity-card', className)}>
      <div className="entity-info">
        <div className="entity-title">
          <span className="rule-index" {...handle}>{index}</span>
          {badge}
          <h4 title={title}>{title}</h4>
          {titleExtra}
        </div>
        {children}
      </div>
      <div className="entity-side">
        {facts.length > 0 ? (
          <div className="entity-tags">
            {facts.map((fact) => (
              <span
                key={fact.text}
                className={joinClassNames('meta-pill', fact.className)}
                title={fact.title}
              >
                {fact.text}
              </span>
            ))}
          </div>
        ) : null}
        {actions}
      </div>
      {wide ? <div className="entity-wide">{wide}</div> : null}
    </div>
  );
}
