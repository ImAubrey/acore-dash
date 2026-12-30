import { useState } from 'react';
import { formatConnectionCount } from '../common/formatConnectionCount';
import { drainError, relayState } from './runtimeStatus';

function Stat({ label, value }) {
  return <div className="runtime-stat"><span>{label}</span><strong>{value}</strong></div>;
}

function EngineStatus({ name, state, label, children }) {
  return (
    <details className="runtime-engine-row">
      <summary>
        <span>{name}</span>
        <span className={`runtime-badge ${state}`}>{label}</span>
      </summary>
      <p>{children}</p>
    </details>
  );
}

function EbpfStatus({ live, config, t }) {
  const row = (state, label, detail) => <EngineStatus name="eBPF" state={state} label={label}>{detail}</EngineStatus>;
  if (live?.mode === 'tc') {
    const [state, label] = {
      attached: ['enabled', t('TC attached', 'TC 已挂载')],
      incomplete: ['error', t('TC incomplete', 'TC 挂载异常')],
      pending: ['meter', t('TC pending', 'TC 待挂载')],
      unknown: ['unknown', t('TC unknown', 'TC 状态未知')]
    }[live.status];
    const statuses = {
      missing: t('Missing', '缺失'), replaced: t('Replaced', '已被替换'),
      pending: t('Pending', '待挂载'), unknown: t('Unknown', '未知')
    };
    const directions = { ingress: t('ingress', '入站'), egress: t('egress', '出站') };
    if (!live.hooks.length) return row(state, label, t('No TC hooks reported.', '内核未报告 TC 挂载点。'));
    return row(state, label, live.hooks.map(({ interface: name, direction, status, programId }, index) => {
      const result = status === 'attached' ? `${t('Program ID', '程序 ID')} ${programId}` : statuses[status];
      const line = name ? `${name} · ${directions[direction]} · ${result}` : t('Unknown hook', '未知挂载点');
      return <span key={index}>{index > 0 && <br />}{line}</span>;
    }));
  }

  // Fall back to configuration only for cores without a live report.
  const mode = live?.mode ?? (!config ? 'unavailable' : !config.enabled ? 'disabled' : config.dryRun ? 'dryRun' : 'configured');
  switch (mode) {
    case 'unavailable': return row('unknown', t('Not reported', '未提供'), t('Configuration unavailable.', '内核未提供 eBPF 配置信息。'));
    case 'disabled': return row('disabled', t('Disabled', '未开启'), t('Disabled in the current configuration.', '当前配置未启用。'));
    case 'configured': return row('configured', t('Configured on', '配置已开启'), config.observerOnly
      ? t('Observer mode. Attachment status unavailable.', '仅观察模式，挂载状态未知。')
      : t('eBPF live attachment is not reported.', '内核未报告实际挂载状态。'));
    case 'dryRun': return row('meter', t('Dry run', '演练模式'), t('Dry run does not attach the data plane.', '演练模式不会挂载数据面。'));
    case 'observer': return row('meter', t('Observer only', '仅观察'), t('This instance only observes flows.', '当前实例仅观察流量。'));
    case 'external': return row('unknown', t('External TC', '外部 TC'), t('External TC program attachment is unverified.', '无法核实外部 TC 程序的挂载状态。'));
    case 'skLookup': return row('unknown', 'SK_LOOKUP', t('TC status does not apply to SK_LOOKUP.', 'SK_LOOKUP 模式不涉及 TC 挂载。'));
    case 'none': return row('disabled', t('TC disabled', '未启用 TC'), t('The core is not using TC.', '当前内核未使用 TC。'));
    case 'multiple': return row('unknown', t('Multiple instances', '多个实例'), t('TC status is unavailable for multiple instances.', '多个实例运行时无法确认 TC 挂载状态。'));
    default: return row('unknown', t('Unknown', '未知'), t('Unrecognized eBPF status.', '无法识别内核报告的 eBPF 状态。'));
  }
}

// Ends every draining generation at once instead of at its deadline.
function DrainNow({ rows, endDrain, refresh, notify, format, t }) {
  const [step, setStep] = useState('idle');
  const draining = rows.filter((row) => row.state === 'draining');
  if (!draining.length) return null;
  const supported = draining.some((row) => row.endable);
  const names = draining.map((row) => row.name).join(', ');
  const remaining = draining.reduce((sum, row) => sum + row.remaining, 0);
  const run = async () => {
    setStep('busy');
    const say = (tone, message) => notify?.({ channel: 'core-drain', tone, message });
    try {
      const { ended = [], pending = [] } = await endDrain();
      if (pending.length) say('progress', `${pending.join(', ')} ${t('is still closing connections.', '仍在关闭连接，稍后自动退出。')}`);
      else say('success', ended.length ? `${ended.join(', ')} ${t('drained.', '已排空。')}` : t('Nothing left to drain.', '没有需要排空的旧代。'));
    } catch (err) {
      say('error', `${t('Drain failed:', '排空失败：')} ${drainError(err)}`);
    }
    setStep('idle');
    refresh?.();
  };
  if (step === 'idle') {
    return (
      <div className="runtime-drain-action">
        <span>{supported ? '' : t('Update the core to end the drain from here.', '当前内核不支持立即排空，升级后可用。')}</span>
        <button type="button" className="danger small" disabled={!supported} onClick={() => setStep('confirm')}>{t('Drain now', '一键排空')}</button>
      </div>
    );
  }
  return (
    <div className="runtime-drain-action" role="group" aria-label={t('Confirm drain', '确认排空')}>
      <span>{t(`Close the ${format(remaining)} connections left on ${names}? Clients have to reconnect.`, `立即断开 ${names} 剩余的 ${format(remaining)} 条连接？客户端需要重新连接。`)}</span>
      <button type="button" className="ghost small" disabled={step === 'busy'} onClick={() => setStep('idle')}>{t('Cancel', '取消')}</button>
      <button type="button" className="danger small" disabled={step === 'busy'} onClick={run}>{step === 'busy' ? t('Draining…', '排空中…') : t('Confirm', '确认排空')}</button>
    </div>
  );
}

function DrainProgress({ rows, endDrain, refresh, notify, t, zh }) {
  if (!rows?.length) return null;
  const locale = zh ? 'zh-CN' : 'en-US';
  const format = (n) => n.toLocaleString(locale);
  return (
    <div className="runtime-drain">
      <DrainNow rows={rows} endDrain={endDrain} refresh={refresh} notify={notify} format={format} t={t} />
      {rows.map(({ name, state, remaining, initial, percent, deadline }) => {
        const label = state === 'yielded' ? t('Monitoring switch', '切换观察中') : t('Draining', '排空中');
        return (
          <div className="runtime-drain-row" key={name}>
            <div className="runtime-drain-line">
              <strong>{name} · {label}</strong>
              <span>{t('Remaining', '剩余连接')} {format(remaining)}{initial !== null && ` / ${format(initial)}`}</span>
              {percent !== null && <b>{percent}%</b>}
            </div>
            {percent !== null && (
              <progress value={initial - remaining} max={initial} aria-label={`${name} ${t('connections drained', '连接排空进度')}`} />
            )}
            {deadline !== null && (
              <time dateTime={new Date(deadline).toISOString()}>
                {t('Deadline', '排空截止')} {new Date(deadline).toLocaleString(locale, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
              </time>
            )}
          </div>
        );
      })}
    </div>
  );
}

function formatUptime(seconds, zh) {
  const units = zh ? ['天', '小时', '分钟', '秒'] : ['d', 'h', 'm', 's'];
  const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
  const first = Math.min(values.findIndex((value) => value > 0) >>> 0, 3);
  return values.slice(first, first + 2).map((value, i) => zh ? `${value} ${units[first + i]}` : `${value}${units[first + i]}`).join(' ');
}

export function RuntimeCards({ snapshot, refresh, endDrain, notify, formatBytes, uiLanguage }) {
  const zh = uiLanguage === 'zh';
  const t = (en, cn) => zh ? cn : en;
  const memory = snapshot?.metrics?.memory;
  const core = snapshot?.metrics?.core;
  const relay = snapshot?.metrics?.relay;
  const dns = snapshot?.metrics?.dns;
  const state = relayState(relay);
  const bytes = (value) => value === null || value === undefined ? '—' : formatBytes(value);
  const count = (value) => value === null || value === undefined ? '—' : formatConnectionCount(value);
  const unknown = t('Not reported', '未提供');
  const states = {
    enabled: t('Enabled', '已开启'), disabled: t('Disabled', '未开启'),
    meter: t('Meter only', '仅观测'), error: t('Fallback', '已回退'), unknown
  };
  const dnsState = !dns ? 'unknown' : dns.queries > 0 ? 'enabled' : 'configured';
  const dnsLabel = !dns ? unknown : dns.queries > 0 ? t('Active', '已运行') : t('Available', '可用');
  const interval = t('Every 5s', '每 5 秒');
  const limit = <Stat label={t('Soft limit', '软内存上限')} value={memory?.limit === 0 ? t('Unlimited', '未限制') : bytes(memory?.limit)} />;
  return <>
    <section className="panel span-7 runtime-memory-panel" aria-label={t('Core memory', '内核内存')}>
      <div className="panel-header">
        <h2>
          {t('Core memory', '内核内存')}
          {core && <span className={`runtime-core ${core.toLowerCase()}`} title={t(`The connected core is the ${core} version`, `当前连接的内核是 ${core} 版本`)}>{t(`${core} core`, `${core} 内核`)}</span>}
        </h2>
        <span className={`runtime-badge ${snapshot?.metrics ? 'enabled' : 'unknown'}`}>{!snapshot ? t('Loading', '读取中') : snapshot.metrics ? t('Live', '实时') : t('Unavailable', '无法获取')}</span>
      </div>
      <div className="runtime-memory-headline">
        <strong>{bytes(memory?.used)}</strong>
        <span>{memory?.native ? t('Process memory', '进程内存占用') : t('Go memory', 'Go 内存占用')}</span>
      </div>
      <div className="runtime-stat-grid">
        {memory?.native ? <>
          <Stat label={t('Peak', '内存峰值')} value={bytes(memory.peak)} />
          {memory.heap !== null && <Stat label={t('Heap and stacks', '堆与栈')} value={bytes(memory.heap)} />}
          {limit}
          <Stat label={t('Uptime', '已运行')} value={memory.uptime === null ? '—' : formatUptime(memory.uptime, zh)} />
          <Stat label={t('Running tasks', '活动任务')} value={count(memory.tasks)} />
          <Stat label={t('Worker threads', '工作线程')} value={count(memory.workers)} />
        </> : <>
          <Stat label={t('Heap allocated', '堆已分配')} value={bytes(memory?.heap)} />
          <Stat label={t('Stack in use', '栈占用')} value={bytes(memory?.stack)} />
          <Stat label={t('Reserved', '运行时保留')} value={bytes(memory?.reserved)} />
          {limit}
          <Stat label={t('GC cycles', 'GC 次数')} value={count(memory?.gcCycles)} />
          <Stat label={t('GC CPU share', 'GC CPU 占比')} value={memory?.gcCPU == null ? '—' : `${(memory.gcCPU * 100).toFixed(2)}%`} />
        </>}
      </div>
      <DrainProgress rows={snapshot?.metrics?.handover} endDrain={endDrain} refresh={refresh} notify={notify} t={t} zh={zh} />
      <p className="runtime-footnote">{memory?.native
        ? t('Resident memory (RSS) of the process. The Rust core has no garbage collector.', '进程实际占用的物理内存（RSS）。Rust 内核没有垃圾回收，因此没有 GC 数据。')
        : t('Go memory excludes released pages. Process RSS may differ.', '已扣除归还系统的内存页，与进程 RSS 口径不同。')}</p>
    </section>
    <section className="panel span-5 runtime-engines-panel" aria-label={t('Acceleration status', '加速状态')}>
      <div className="panel-header">
        <h2>{t('Acceleration status', '加速状态')}</h2>
        <time className="runtime-updated" title={interval}>
          <span>{interval} · </span>{snapshot ? new Date(snapshot.updatedAt).toLocaleTimeString([], { hour12: false }) : '—'}
        </time>
        <button type="button" className="runtime-refresh" onClick={refresh} aria-label={t('Refresh', '刷新')} title={t('Refresh', '刷新')}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6" />
          </svg>
        </button>
      </div>
      <div className="runtime-engine-list">
        <EbpfStatus live={snapshot?.metrics?.ebpfTproxy} config={snapshot?.ebpf} t={t} />
        <EngineStatus name={t('Fast forwarding engine', '快速转发引擎')} state={state} label={states[state]}>
          {!relay ? t('Forwarding mode unavailable.', '当前内核未报告转发引擎模式。')
            : relay.failed ? t('Engine unavailable, using the standard path.', '引擎不可用，使用常规路径。')
            : <>{relay.mode || unknown} · {t('Active', '活动')} {count(relay.active)} · {t('Relayed', '已转发')} {count(relay.relayed)}{relay.shards !== null && <> · {t('Shards', '分片')} {count(relay.shards)}</>}</>}
        </EngineStatus>
        <EngineStatus name={t('DNS fast path', 'DNS 快速路径')} state={dnsState} label={dnsLabel}>
          {dns ? <>{t('Queries', '查询')} {count(dns.queries)} · {t('Cache hits', '缓存命中')} {count(dns.cached)} · {t('Forwarded', '已转发')} {count(dns.forwarded)}</>
            : t('Query counts unavailable.', '当前内核未报告 DNS 快速路径计数。')}
        </EngineStatus>
      </div>
      {snapshot?.unavailable && (
        <p className="runtime-error">{t('Cannot read metrics. Check the connection and access key.', '无法读取运行指标，请检查内核连接和访问密钥。')}</p>
      )}
    </section>
  </>;
}
