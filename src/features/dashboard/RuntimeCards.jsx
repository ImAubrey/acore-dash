import { formatConnectionCount } from '../common/formatConnectionCount';
import { relayState } from './runtimeStatus';

function Stat({ label, value }) {
  return <div className="runtime-stat"><span>{label}</span><strong>{value}</strong></div>;
}

export function RuntimeCards({ snapshot, refresh, formatBytes, uiLanguage }) {
  const zh = uiLanguage === 'zh';
  const t = (en, cn) => zh ? cn : en;
  const memory = snapshot?.metrics?.memory;
  const relay = snapshot?.metrics?.relay;
  const dns = snapshot?.metrics?.dns;
  const ebpf = snapshot?.ebpf;
  const state = relayState(relay);
  const bytes = (value) => value === null || value === undefined ? '—' : formatBytes(value);
  const count = (value) => value === null || value === undefined ? '—' : formatConnectionCount(value);
  const unknown = t('Not reported', '未提供');
  const states = {
    enabled: t('Enabled', '已开启'), disabled: t('Disabled', '未开启'),
    meter: t('Meter only', '仅观测'), error: t('Fallback', '已回退'), unknown
  };
  const ebpfState = !ebpf ? 'unknown' : !ebpf.enabled ? 'disabled' : ebpf.dryRun ? 'meter' : 'configured';
  const ebpfLabel = ebpfState === 'configured' ? t('Configured on', '配置已开启') : ebpf?.dryRun ? t('Dry run', '演练模式') : states[ebpfState];
  return <>
    <section className="panel span-5 runtime-memory-panel" aria-label={t('Core memory', '内核内存')}>
      <div className="panel-header">
        <div><h2>{t('Core memory', '内核内存')}</h2><p>{t('Memory held by the Acore Go runtime.', 'ACORE 的 Go 运行时当前占用。')}</p></div>
        <span className={`runtime-badge ${snapshot?.metrics ? 'enabled' : 'unknown'}`}>{!snapshot ? t('Loading', '读取中') : snapshot.metrics ? t('Live', '实时') : t('Unavailable', '无法获取')}</span>
      </div>
      <div className="runtime-memory-headline">
        <strong>{bytes(memory?.used)}</strong>
        <span>{t('Go memory in use', 'Go 内存占用')}</span>
      </div>
      <div className="runtime-memory-bar" aria-hidden="true"><span style={{ width: memory?.used ? `${Math.min(100, (memory.heap || 0) / memory.used * 100)}%` : '0%' }} /></div>
      <div className="runtime-stat-grid">
        <Stat label={t('Heap allocated', '堆已分配')} value={bytes(memory?.heap)} />
        <Stat label={t('Stack in use', '栈占用')} value={bytes(memory?.stack)} />
        <Stat label={t('Runtime reserved', '运行时保留')} value={bytes(memory?.reserved)} />
        <Stat label={t('Soft memory limit', '软内存上限')} value={memory?.limit === 0 ? t('Unlimited', '未限制') : bytes(memory?.limit)} />
        <Stat label={t('GC cycles', 'GC 次数')} value={count(memory?.gcCycles)} />
        <Stat label={t('GC CPU share', 'GC CPU 占比')} value={memory?.gcCPU == null ? '—' : `${(memory.gcCPU * 100).toFixed(2)}%`} />
      </div>
      <p className="runtime-footnote">{t('Go-managed memory, excluding released pages; not process RSS.', '此处为扣除已归还页后的 Go 管理内存，不含进程全部 RSS。')}</p>
    </section>
    <section className="panel span-7 runtime-engines-panel" aria-label={t('Acceleration status', '加速状态')}>
      <div className="panel-header">
        <div><h2>{t('Acceleration status', '加速状态')}</h2><p>{t('Core engines and fast paths at a glance.', '查看内核引擎与快速路径的当前状态。')}</p></div>
        <button type="button" className="ghost small" onClick={refresh}>{t('Refresh', '刷新')}</button>
      </div>
      <div className="runtime-engine-list">
        <div className="runtime-engine-row">
          <div className="runtime-engine-heading"><h3>eBPF</h3><span className={`runtime-badge ${ebpfState}`}>{ebpfLabel}</span></div>
          <p>{!ebpf ? t('The core did not provide its eBPF configuration.', '内核未提供 eBPF 配置信息。') : !ebpf.enabled ? t('Disabled in the current configuration.', '当前配置未启用。') : ebpf.dryRun ? t('Dry run does not attach the data plane.', '演练模式不会挂载数据面。') : ebpf.observerOnly ? t('Observer configuration; attachment is not reported.', '仅观察配置；内核未报告实际挂载状态。') : t('Enabled in configuration; live attachment is not reported.', '配置已开启；内核未报告实际挂载状态。')}</p>
        </div>
        <div className="runtime-engine-row">
          <div className="runtime-engine-heading"><h3>{t('Fast forwarding engine', '快速转发引擎')}</h3><span className={`runtime-badge ${state}`}>{states[state]}</span></div>
          <p>{relay ? <>{relay.mode || unknown}{relay.failed ? t(' · Engine unavailable, using the standard path', ' · 引擎不可用，使用常规路径') : <> · {t('Active', '活动')} {count(relay.active)} · {t('Relayed', '已转发')} {count(relay.relayed)} · {t('Shards', '分片')} {count(relay.shards)}</>}</> : t('This core does not report its forwarding engine mode.', '当前内核未报告转发引擎模式。')}</p>
        </div>
        <div className="runtime-engine-row">
          <div className="runtime-engine-heading"><h3>{t('DNS fast path', 'DNS 快速路径')}</h3><span className={`runtime-badge ${dns ? dns.queries > 0 ? 'enabled' : 'configured' : 'unknown'}`}>{dns ? dns.queries > 0 ? t('Active', '已运行') : t('Available', '可用') : unknown}</span></div>
          <p>{dns ? <>{t('Queries', '查询')} {count(dns.queries)} · {t('Cache hits', '缓存命中')} {count(dns.cached)} · {t('Forwarded', '已转发')} {count(dns.forwarded)}</> : t('This core does not report DNS fast path counters.', '当前内核未报告 DNS 快速路径计数。')}</p>
        </div>
      </div>
      <div className="runtime-footer"><span>{snapshot?.unavailable ? t('Cannot read metrics. Check the core connection and access key.', '无法读取运行指标，请检查内核连接和访问密钥。') : t('Updates every 5 seconds', '每 5 秒更新')}</span><time>{snapshot ? new Date(snapshot.updatedAt).toLocaleTimeString() : '—'}</time></div>
    </section>
  </>;
}
