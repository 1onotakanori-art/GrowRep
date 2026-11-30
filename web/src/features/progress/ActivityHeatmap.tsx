import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useMode } from '../../context/ModeContext';
import { Skeleton } from '../../components/ui';
import { getDailyDateKeyJST } from '../../lib/daily-mission';
import {
  buildHeatmap,
  computeActivityStats,
  countByDay,
  type ActivityEntry,
} from '../../lib/activity-log';
import { loadMyActivity } from '../../lib/activity-log-engine';
import styles from './ActivityHeatmap.module.css';

const WEEKDAYS = ['月', '火', '水', '木', '金', '土', '日'];

function formatDay(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return `${m}月${d}日(${WEEKDAYS[dow]})`;
}

/** 草表示（日ごとの投稿数）と、連続投稿・種目数などの数字。 */
export default function ActivityHeatmap() {
  const { user } = useAuth();
  const { refreshToken } = useMode();
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await loadMyActivity(user.uid);
        if (!cancelled) {
          setEntries(list);
          setError(false);
        }
      } catch (e) {
        console.error('[成長ログ] 投稿の取得に失敗:', e);
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, refreshToken]);

  const { columns, stats, counts } = useMemo(() => {
    const list = entries ?? [];
    const c = countByDay(list);
    return {
      counts: c,
      columns: buildHeatmap(c),
      stats: computeActivityStats(list),
    };
  }, [entries]);

  // 最新の週が見えるよう、右端までスクロールしておく
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [columns]);

  if (error && !entries) {
    return <div className={styles.wrap}>投稿の記録を読み込めませんでした</div>;
  }
  if (!entries) return <Skeleton count={1} />;

  const today = getDailyDateKeyJST();
  const selectedCount = selected ? counts.get(selected) || 0 : 0;

  const tiles = [
    { icon: 'fa-fire', label: '連続投稿', value: stats.currentStreak, unit: '日', hot: true },
    { icon: 'fa-trophy', label: '最長連続', value: stats.longestStreak, unit: '日' },
    { icon: 'fa-dumbbell', label: '種目数', value: stats.exerciseCount, unit: '種目' },
    { icon: 'fa-pen-to-square', label: '総投稿', value: stats.totalPosts, unit: '件' },
  ];

  return (
    <div className={styles.wrap}>
      <div className={styles.stats}>
        {tiles.map((t) => (
          <div key={t.label} className={styles.tile}>
            <span className={t.hot && t.value > 0 ? styles.tileIconHot : styles.tileIcon}>
              <i className={`fa-solid ${t.icon}`} />
            </span>
            <span className={styles.tileValue}>
              {t.value}
              <small>{t.unit}</small>
            </span>
            <span className={styles.tileLabel}>{t.label}</span>
          </div>
        ))}
      </div>

      <div className={styles.board}>
        <div className={styles.weekdays} aria-hidden>
          {WEEKDAYS.map((w, i) => (
            <span key={w}>{i % 2 === 0 ? w : ''}</span>
          ))}
        </div>
        <div className={styles.scroller} ref={scrollRef}>
          <div className={styles.grid}>
            {columns.map((col) => (
              <div key={col.cells[0].dateKey} className={styles.col}>
                <span className={styles.month}>
                  {col.monthLabel !== null ? `${col.monthLabel}月` : ''}
                </span>
                {col.cells.map((cell) =>
                  cell.future ? (
                    <span key={cell.dateKey} className={styles.cellFuture} />
                  ) : (
                    <button
                      key={cell.dateKey}
                      type="button"
                      className={[
                        styles.cell,
                        styles[`l${cell.level}`],
                        cell.dateKey === today ? styles.today : '',
                        cell.dateKey === selected ? styles.selected : '',
                      ].join(' ')}
                      aria-label={`${formatDay(cell.dateKey)} ${cell.count}件`}
                      onClick={() =>
                        setSelected((s) => (s === cell.dateKey ? null : cell.dateKey))
                      }
                    />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.foot}>
        <span className={styles.detail}>
          {selected ? (
            <>
              {formatDay(selected)} <b>{selectedCount}件</b>
            </>
          ) : (
            <>
              投稿した日 <b>{stats.activeDays}日</b>
            </>
          )}
        </span>
        <span className={styles.legend} aria-hidden>
          少
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className={`${styles.legendCell} ${styles[`l${l}`]}`} />
          ))}
          多
        </span>
      </div>
    </div>
  );
}
