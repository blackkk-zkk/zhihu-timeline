import type { Bucket, Stance } from '../types';
import { TONE } from '../lib/palette';
import { pct, shares } from '../lib/stats';

const ORDER = { neg: 0, neutral: 1, pos: 2 }; // 自上而下：负面、中间、正面，正负之间的「潮线」一眼可见

type BarBucket = Pick<Bucket, 'key' | 'n' | 'status' | 'counts'> & { label?: string };

interface Props {
  buckets: BarBucket[];
  stances: Stance[];
  selected?: number;
  onSelect?: (i: number) => void;
  compact?: boolean;
}

/** 观点条形码：每个时间段一根柱子，柱内按立场占比分段。完整版兼作时间导航 */
export function Barcode({ buckets, stances, selected, onSelect, compact }: Props) {
  const ordered = [...stances].sort((a, b) => ORDER[a.tone] - ORDER[b.tone]);
  return (
    <div className={`barcode${compact ? ' compact' : ''}`}>
      {buckets.map((b, i) => {
        const s = shares(b, stances);
        const label = b.label ?? b.key;
        const tip = s
          ? `${label}：${stances.map((x) => `${x.label} ${pct(s[x.key])}`).join('，')}（${b.n} 条${b.status === 'thin' ? '，样本不足' : ''}）`
          : `${label}：没有样本`;
        const cls = `bc-col ${b.status}${selected === i ? ' sel' : ''}`;
        const body = (
          <>
            <span className="bc-bar">
              {s ? (
                ordered.map((st) => (
                  <span key={st.key} className="bc-seg" style={{ flexGrow: s[st.key], background: TONE[st.tone] }} />
                ))
              ) : (
                <span className="bc-empty">无</span>
              )}
            </span>
            {!compact && (
              <span className="bc-label">
                <span className="full">{label}</span>
                {/^\d{4}$/.test(label) && <span className="short">{label.slice(2)}</span>}
              </span>
            )}
            {!compact && <span className="bc-n">{b.n || '—'}</span>}
          </>
        );
        return onSelect ? (
          <button key={b.key} type="button" className={cls} title={tip} aria-label={tip} aria-pressed={selected === i} onClick={() => onSelect(i)}>
            {body}
          </button>
        ) : (
          <span key={b.key} className={cls} title={tip}>
            {body}
          </span>
        );
      })}
    </div>
  );
}

export function StanceLegend({ stances, thinThreshold }: { stances: Stance[]; thinThreshold?: number }) {
  return (
    <div className="legend">
      {stances.map((s) => (
        <span key={s.key} className="legend-item">
          <i style={{ background: TONE[s.tone] }} />
          {s.label}
        </span>
      ))}
      {thinThreshold !== undefined && (
        <span className="legend-item muted">
          <i className="hollow" />
          本段少于 {thinThreshold} 条
        </span>
      )}
    </div>
  );
}
