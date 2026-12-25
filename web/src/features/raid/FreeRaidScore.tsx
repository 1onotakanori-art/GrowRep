import {
  FREE_RAID_LABEL,
  FREE_RAID_SLOTS,
  formatPoints,
  type FreeRaidState,
} from '../../lib/free-raid';
import { formatDailyCount, formatDailyDateLabel } from '../../lib/daily-mission';
import { ViewHeader } from '../../components/ui';
import styles from '../../views/RaidScoreView.module.css';

/** 年末年始レイドの成績表（レイドモードの「得点」タブ）。 */
export default function FreeRaidScore({ state }: { state: FreeRaidState }) {
  const ranked = state.members.filter((m) => m.points > 0);
  const max = ranked[0]?.points || 0;
  // 同点は同順位（1,2,2,4…）
  const rankOf = (points: number) =>
    ranked.filter((m) => m.points > points).length + 1;

  return (
    <div className="fade-in">
      <ViewHeader
        icon="fa-ranking-star"
        title={FREE_RAID_LABEL}
        action={
          <span className={styles.count}>
            {state.cleared
              ? '討伐完了'
              : `残り ${formatPoints(Math.ceil(state.remaining))}pt`}
          </span>
        }
      />
      <p className={styles.lead}>
        みんなで {formatPoints(state.points)}pt のダメージ（ボスの体力は{' '}
        {formatPoints(state.goal)}pt）。
        {state.finisher && `とどめは ${state.finisher} さん。`}
        1回のポイントは「種目の倍率 × その人の倍率」に、弱点と総攻撃のボーナスを掛けたものです。
      </p>

      <div className={styles.card}>
        <div className={styles.cardHead}>
          <span>
            <i className="fa-solid fa-ranking-star" /> 総合
          </span>
        </div>
        {ranked.length === 0 ? (
          <p className={styles.empty}>まだ誰も投稿していません。</p>
        ) : (
          <ul className={styles.rankList}>
            {ranked.map((m) => (
              <li
                key={m.userId}
                className={`${styles.rankRow} ${m.isMe ? styles.rankMe : ''}`}
              >
                <span className={styles.rankNo}>{rankOf(m.points)}</span>
                <span className={styles.rankName}>
                  {m.userName}
                  <span className={styles.rankDays}>{m.activeDays}日参加</span>
                </span>
                <span className={styles.rankBarWrap}>
                  <span
                    className={styles.rankBar}
                    style={{ width: `${max > 0 ? (m.points / max) * 100 : 0}%` }}
                  />
                </span>
                <span className={styles.rankPt}>
                  {formatPoints(m.points)}
                  <span className={styles.rankPtUnit}>pt</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {ranked.length > 0 && (
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span>
              <i className="fa-solid fa-dumbbell" /> 種目ごとの回数
            </span>
          </div>
          <div className={styles.dayList}>
            {ranked.map((m) => (
              <div key={m.userId} className={styles.dayCard}>
                <div className={styles.dayHead}>
                  <span className={styles.dayLabel}>{m.userName}</span>
                </div>
                <div className={styles.dayTops}>
                  {FREE_RAID_SLOTS.filter((s) => m.reps[s.id] > 0).map((s) => (
                    <span
                      key={s.id}
                      className={`${styles.dayTop} ${m.isMe ? styles.dayTopMe : ''}`}
                    >
                      {s.label} {formatDailyCount(m.reps[s.id])}回
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={styles.card}>
        <div className={styles.cardHead}>
          <span>
            <i className="fa-solid fa-calendar-day" /> 日ごとの合計
          </span>
        </div>
        <div className={styles.dayList}>
          {[...state.days].reverse().map((d) => (
            <div key={d.dateKey} className={styles.dayCard}>
              <div className={styles.dayHead}>
                <span className={styles.dayLabel}>
                  Day {d.day}
                  <span className={styles.dayDate}>
                    {formatDailyDateLabel(d.dateKey)}
                  </span>
                </span>
                <span className={styles.dayTotal}>{formatPoints(d.points)}pt</span>
              </div>
              <div className={styles.dayBody}>
                <span>弱点 {d.weak.label}</span>
                <span>
                  {d.raiders}人が参加{d.rally && '・総攻撃'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
