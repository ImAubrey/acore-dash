export function CardHeader({ title, description, children }) {
  return (
    <div className="panel-header">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {children ? <div className="chart-meta">{children}</div> : null}
    </div>
  );
}
