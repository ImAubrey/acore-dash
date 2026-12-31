import { EntityActions, EntityCard, TrafficBadge } from '../common/EntityCard';
import { PanelHeader, SectionList } from '../common/panelPrimitives';
import { useTagTraffic } from '../connections/tagTraffic';
import { DnsEditorCard } from './DnsEditorCard';

const describeEndpoint = (inbound) => {
  const listen = String(inbound?.listen || '').trim();
  const port = String(inbound?.port ?? '').trim();
  if (!listen && !port) return '';
  return `${listen || '0.0.0.0'}${port ? `:${port}` : ''}`;
};

const describeSniffing = (sniffing, zh) => {
  if (sniffing?.enabled !== true) return zh ? '嗅探关闭' : 'sniffing off';
  if (sniffing.routeOnly) return zh ? '嗅探 · 仅路由' : 'sniffing · route only';
  return zh ? '嗅探 · 允许改写' : 'sniffing · override allowed';
};

export function InboundsPanel({
  uiLanguage,
  section,
  reloadSection,
  connections,
  dnsEditor,
  hotReloadBusy,
  openRulesModal,
  openDeleteConfirm,
  openInfoModal
}) {
  const zh = uiLanguage === 'zh';
  const { inbounds } = section.value;
  const trafficByTag = useTagTraffic(connections, 'inboundTag');

  return (
    <section className="panel">
      <PanelHeader
        title="Inbounds"
        actions={(
          <button className="ghost" type="button" onClick={() => reloadSection('inbounds')}>Reload config</button>
        )}
      />
      <div className="section-grid">
        <div className="group-card">
          <div className="group-header">
            <div>
              <h3>Inbound list</h3>
              {section.path ? <p className="group-meta mono">Config: {section.path}</p> : null}
            </div>
            <div className="group-actions">
              <button className="primary" type="button" disabled={!section.ready} onClick={() => openRulesModal('inbound', 'insert')}>
                Add inbound
              </button>
            </div>
          </div>
          <SectionList
            section={section}
            onRetry={() => reloadSection('inbounds')}
            isEmpty={inbounds.length === 0}
            empty="No inbounds configured."
          >
            <div className="entity-list">
              {inbounds.map((inbound, index) => {
                const tag = String(inbound?.tag || '').trim();
                const endpoint = describeEndpoint(inbound);
                const clients = inbound?.settings?.clients?.length || 0;
                return (
                  <EntityCard
                    key={`${tag || inbound?.protocol || 'inbound'}-${index}`}
                    index={index + 1}
                    title={tag || '(no tag)'}
                    tags={[describeSniffing(inbound?.sniffing, zh), clients > 0 && `${clients} clients`]}
                    actions={(
                      <EntityActions
                        label={`inbound ${tag || index + 1}`}
                        onInfo={() => openInfoModal(`Inbound: ${tag || '(no tag)'}`, inbound || null)}
                        onDelete={() => openDeleteConfirm('inbound', index)}
                        onEdit={() => openRulesModal('inbound', 'edit', { index })}
                      >
                        <TrafficBadge stats={trafficByTag.get(tag)} />
                      </EntityActions>
                    )}
                  >
                    <p>
                      {String(inbound?.protocol || '').trim() || 'unknown'}
                      {' · '}
                      <span className="mono">{endpoint || 'no listen/port'}</span>
                    </p>
                  </EntityCard>
                );
              })}
            </div>
          </SectionList>
        </div>
        <DnsEditorCard editor={dnsEditor} uiLanguage={uiLanguage} hotReloadBusy={hotReloadBusy} openInfoModal={openInfoModal} />
      </div>
    </section>
  );
}
