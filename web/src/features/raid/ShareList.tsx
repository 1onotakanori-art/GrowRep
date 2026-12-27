import { useState } from 'react';
import {
  FREE_RAID_SLOTS,
  formatPoints,
  type FreeRaidMember,
  type FreeRaidState,
} from '../../lib/free-raid';
import { formatDailyCount } from '../../lib/daily-mission';
import { RAID_TITLES, isGoldTitle } from '../../lib/raid-items';
import SlotDot from './SlotDot';
import color from './SlotColor.module.css';
import styles from './ShareList.module.css';

const doneSlots = (m: FreeRaidMember) =>
  FREE_RAID_SLOTS.filter((s) => m.reps[s.id] > 0);

/**
 * みんなの貢献。棒の長さは合計ポイント、中の色は種目ごとのポイント。
 * 行を押すと、その人の種目ごとの回数とポイントが開く。
 */
export default function ShareList({ state }: { state: FreeRaidState }) {
  const [open, setOpen] = useState<string | null>(null);
  const { members } = state;
  const max = members[0]?.points || 0;
  // 同点は同順位（1,2,2,4…）
  const rankOf = (points: number) =>
    members.filter((m) => m.points > points).length + 1;

  return (
    <>
      <ul className={styles.legend} aria-label="種目の色">
        {FREE_RAID_SLOTS.map((s) => (
          <li key={s.id}>
            <SlotDot id={s.id} />
            {s.command}
          </li>
        ))}
      </ul>
      <ul className={styles.list}>
        {members.map((m) => {
          const slots = doneSlots(m);
          const on = open === m.userId;
          return (
            <li key={m.userId} className={m.isMe ? styles.me : undefined}>
              <button
                type="button"
                className={styles.row}
                aria-expanded={on}
                disabled={slots.length === 0}
                onClick={() => setOpen(on ? null : m.userId)}
              >
                {m.title && (
                  <span className={isGoldTitle(m.title) ? styles.goldTitle : styles.title}>
                    {RAID_TITLES[m.title]}
                  </span>
                )}
                <span className={styles.no}>{m.points > 0 ? rankOf(m.points) : '—'}</span>
                <span className={styles.name}>{m.userName}</span>
                <span className={styles.days}>
                  {m.activeDays}日参加・{Math.round(m.share * 100)}%
                </span>
                <span className={styles.pt}>
                  {formatPoints(m.points)}
                  <span>pt</span>
                </span>
                <i
                  className={`fa-solid fa-chevron-down ${styles.arrow} ${on ? styles.arrowOn : ''}`}
                  aria-hidden="true"
                />
                <span className={styles.track}>
                  <span
                    className={styles.fill}
                    style={{ width: `${max > 0 ? (m.points / max) * 100 : 0}%` }}
                  >
                    {slots.map((s) => (
                      <span
                        key={s.id}
                        className={color[s.id]}
                        style={{ flexGrow: m.slotPoints[s.id] }}
                      />
                    ))}
                  </span>
                </span>
              </button>
              {on && (
                <ul className={styles.detail}>
                  {slots.map((s) => (
                    <li key={s.id}>
                      <SlotDot id={s.id} />
                      <span>{s.label}</span>
                      <span className={styles.reps}>{formatDailyCount(m.reps[s.id])}回</span>
                      <strong>{formatPoints(m.slotPoints[s.id])}pt</strong>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
