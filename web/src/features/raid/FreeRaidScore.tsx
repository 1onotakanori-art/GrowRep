import {
  FREE_RAID_LABEL,
  FREE_RAID_SLOTS,
  formatPoints,
  type FreeRaidState,
} from '../../lib/free-raid';
import { formatDailyCount, formatDailyDateLabel } from '../../lib/daily-mission';
import { ViewHeader } from '../../components/ui';
import styles from '../../views/RaidScoreView.module.css';
import raid from './FreeRaid.module.css';

/** 年末年始レイドの記録（レイドモードの「記録」タブ）。戦闘記録と、みんなの貢献。 */
export default function FreeRaidScore({ state }: { state: FreeRaidState }) {
  const ranked = state.members.filter((m) => m.points > 0);
  const max = state.members[0]?.points || 0;
  // 同点は同順位（1,2,2,4…）
  const rankOf = (points: number) =>
    ranked.filter((m) => m.points > points).length + 1;

  return (
    <div className="fade-in">
      <ViewHeader
        icon="fa-scroll"
        title={`${FREE_RAID_LABEL}の記録`}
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
      </p>

      <div className={styles.card}>
        <div className={styles.cardHead}>
          <span>
            <i className="fa-solid fa-hand-fist" /> 戦闘記録
          </span>
          <span className={styles.count}>今日 {formatPoints(state.todayPoints)}pt</span>
        </div>
        {state.attacks.length === 0 ? (
          <p className={styles.empty}>まだ誰も攻撃していません。</p>
        ) : (
          <ul className={raid.log}>
            {state.attacks.map((a) => (
              <li key={a.id} className={a.isMe ? raid.logMe : undefined}>
                <span className={raid.logText}>
                  <strong>{a.userName}</strong> {a.label} {formatDailyCount(a.reps)}回
                  {a.weak && <span className={raid.logWeak}>弱点</span>}
                </span>
                <span className={raid.logPts}>{formatPoints(a.points)}pt</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={styles.card}>
        <div className={styles.cardHead}>
          <span>
            <i className="fa-solid fa-people-group" /> みんなの貢献
          </span>
          <span className={styles.count}>
            {state.activeCount}/{state.members.length} 人が参加
          </span>
        </div>
        <ul className={styles.rankList}>
          {state.members.map((m) => (
            <li
              key={m.userId}
              className={`${styles.rankRow} ${m.isMe ? styles.rankMe : ''}`}
            >
              <span className={styles.rankNo}>
                {m.points > 0 ? rankOf(m.points) : '—'}
              </span>
              <span className={styles.rankName}>
                {m.userName}
                <span className={styles.rankDays}>
                  {m.activeDays}日参加・{Math.round(m.share * 100)}%
                </span>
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
        <p className={styles.note}>並ぶのは今日ログインした人と、期間中に記録した人です。</p>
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
