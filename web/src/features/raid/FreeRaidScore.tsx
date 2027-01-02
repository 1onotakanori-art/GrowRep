import {
  FREE_RAID_LABEL,
  FREE_RAID_SLOTS,
  formatPoints,
  laterBossOf,
  raidResultLabel,
  type FreeRaidState,
} from '../../lib/free-raid';
import { formatDailyCount, formatDailyDateLabel } from '../../lib/daily-mission';
import { ViewHeader } from '../../components/ui';
import { isRecapOpen, isRecapPeek } from '../../lib/raid-recap';
import RecapEntry from './RecapEntry';
import ShareList from './ShareList';
import SlotDot from './SlotDot';
import styles from '../../views/RaidScoreView.module.css';
import raid from './FreeRaid.module.css';

/** 年末年始レイドの記録（レイドモードの「記録」タブ）。戦闘記録と、みんなの貢献。 */
export default function FreeRaidScore({ state }: { state: FreeRaidState }) {
  const boss = laterBossOf(state.round);
  const ranked = state.members.filter((m) => m.points > 0);

  return (
    <div className="fade-in">
      <ViewHeader
        icon="fa-scroll"
        title={`${FREE_RAID_LABEL}の記録`}
        action={
          <span className={styles.count}>
            {raidResultLabel(state)}
          </span>
        }
      />
      {(isRecapOpen(state.kills, state.asOf) || isRecapPeek()) && <RecapEntry state={state} />}
      {state.kills.length > 0 && (
        <p className={styles.lead}>
          {state.kills.map((k) => (
            <span key={k.round}>
              {laterBossOf(k.round)?.label ?? '第一形態'}のとどめは {k.finisher} さん
              <br />
            </span>
          ))}
          {state.over && !state.cleared && boss && (
            <>
              {boss.label}には、{raidResultLabel(state)}で逃げられました
            </>
          )}
        </p>
      )}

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
                <strong className={raid.logName}>{a.userName}</strong>
                <span className={raid.logSlot}>
                  <SlotDot id={a.slotId} /> {a.label}
                </span>
                <span className={raid.logReps}>{formatDailyCount(a.reps)}回</span>
                <span className={raid.logMarks}>
                  {a.weak && <span className={raid.logWeak}>弱点</span>}
                  {a.chain && <span className={raid.logChain}>連鎖</span>}
                  {a.cheat && (
                    <span className={raid.logChain}>{a.cheat === 'rest' ? '休み' : '2倍'}</span>
                  )}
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
        <ShareList state={state} />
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
                      <SlotDot id={s.id} /> {s.label} {formatDailyCount(m.reps[s.id])}回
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
                  {d.chained > 0 && `・連鎖攻撃${d.chained}回`}
                  {d.counters > 0 && '・ボスが反撃'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
