import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { submitPosts } from '../../lib/posts';
import { RAID_SET_SPLITS, sumSetValues } from '../../lib/multi-set';
import {
  formatDailyCount,
  formatDailyDateLabel,
  getDailyDateKeyJST,
} from '../../lib/daily-mission';
import {
  FREE_RAID_END_DATE_KEY,
  FREE_RAID_LABEL,
  FREE_RAID_START_DATE_KEY,
  formatPoints,
  formatRate,
  isFreeRaidDay,
  roundPoints,
  type FreeRaidSlotId,
  type FreeRaidState,
} from '../../lib/free-raid';
import MultiSetInput from '../daily/MultiSetInput';
import { ViewHeader } from '../../components/ui';
import base from '../../views/DailyMissionView.module.css';
import styles from './FreeRaid.module.css';

/** 最後に選んだ種目。投稿後の再読み込みや画面の行き来でも選び直さずに済むように */
const SLOT_KEY = 'growrep_free_raid_slot';

/** 年末年始レイドの画面（デイリータブ）。種目を選んで、そのまま記録できる。 */
export default function FreeRaidPanel({ state }: { state: FreeRaidState }) {
  const { user } = useAuth();
  const { freeExercises, reloadDailyMission } = useData();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [slotId, setSlotId] = useState<string | null>(() =>
    localStorage.getItem(SLOT_KEY),
  );

  const usable = state.slots.filter((s) => s.exerciseKey);
  const selected = usable.find((s) => s.slot.id === slotId) || usable[0] || null;
  const selectedEx = selected?.exerciseKey
    ? freeExercises[selected.exerciseKey]
    : undefined;
  const maxPoints = state.members[0]?.points || 0;

  function choose(id: FreeRaidSlotId) {
    setSlotId(id);
    localStorage.setItem(SLOT_KEY, id);
  }

  async function handleSubmit(values: number[]): Promise<boolean> {
    if (!user || !selected?.exerciseKey || values.length === 0) return false;
    if (state.preview) {
      toast('下見の表示なので、まだ投稿できません', 'error');
      return false;
    }
    // 画面を開いたまま期間が終わった場合に備え、送信時にも確かめる
    if (!isFreeRaidDay(getDailyDateKeyJST())) {
      toast(`${FREE_RAID_LABEL}は終了しました`, 'error');
      await reloadDailyMission();
      return false;
    }
    setBusy(true);
    try {
      await submitPosts(user, selected.exerciseKey, values);
      const pts = roundPoints(sumSetValues(values) * selected.rate);
      const next = roundPoints(state.points + pts);
      const done = next >= state.goal;
      toast(
        done && !state.cleared
          ? `${formatPoints(pts)}pt 与えて、討伐完了！ おつかれさま 🎉`
          : done
            ? `${formatPoints(pts)}pt を記録しました（みんなの合計 ${formatPoints(next)}pt）`
            : `${formatPoints(pts)}pt のダメージ！（残り ${formatPoints(state.goal - next)}pt）`,
        done ? 'success' : 'info',
      );
      await reloadDailyMission();
      return true;
    } catch {
      toast('投稿に失敗しました', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fade-in">
      <ViewHeader
        icon="fa-dragon"
        title={FREE_RAID_LABEL}
        action={
          <span className={base.date}>{formatDailyDateLabel(state.dateKey)}</span>
        }
      />

      <p className={base.lead}>
        {formatDailyDateLabel(FREE_RAID_START_DATE_KEY)}〜
        {formatDailyDateLabel(FREE_RAID_END_DATE_KEY)}の{state.dayCount}日間、
        <strong>好きな種目</strong>で1体のボスを全員で削り切ります。
        毎日どの種目を選んでも、いくつやってもOK。積んだポイントは最終日まで残ります。
      </p>

      {state.preview && (
        <p className={styles.preview}>
          <i className="fa-solid fa-eye" /> 開始前の下見です。投稿はできません。
        </p>
      )}

      <div className={`${base.card} ${state.cleared ? base.cardDone : ''}`}>
        <div className={`${base.badge} ${base.raidBadge}`}>
          <i
            className={`fa-solid ${state.cleared ? 'fa-circle-check' : 'fa-dragon'}`}
          />
          {state.cleared
            ? '討伐完了'
            : state.day > 0
              ? `Day ${state.day} / ${state.dayCount}`
              : '開始前'}
        </div>
        <div className={base.raidGoalBox}>
          <span className={base.targetLabel}>ボスの残り体力</span>
          <span className={base.targetValue}>
            {formatPoints(state.remaining)}
            <span className={base.targetUnit}>pt</span>
          </span>
        </div>
        <div className={base.progressWrap}>
          <div className={base.progressBar}>
            <div
              className={state.cleared ? base.progressFillDone : base.progressFill}
              style={{ width: `${state.percent}%` }}
            />
          </div>
          <div className={base.progressText}>
            <span>
              {formatPoints(state.points)} / {formatPoints(state.goal)}pt（
              {state.percent}%）
            </span>
            <span>今日 {formatPoints(state.todayPoints)}pt</span>
          </div>
        </div>
      </div>

      <div className={base.distCard}>
        <div className={base.distHead}>
          <span>
            <i className="fa-solid fa-hand-fist" /> 種目を選ぶ
          </span>
          <span className={base.distCount}>
            あなたの合計 {formatPoints(state.me.points)}pt
          </span>
        </div>
        <div className={styles.slots} role="radiogroup" aria-label="種目">
          {state.slots.map((s) => {
            const on = selected?.slot.id === s.slot.id;
            return (
              <button
                key={s.slot.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!s.exerciseKey}
                className={`${styles.slot} ${on ? styles.slotOn : ''}`}
                onClick={() => choose(s.slot.id)}
              >
                <span className={styles.slotPart}>{s.slot.part}</span>
                <span className={styles.slotName}>
                  {s.slot.label}
                  <span className={styles.slotSub}>
                    {s.exerciseKey
                      ? `種目 ×${formatRate(s.slot.multiplier)} ・ あなた ×${s.personal.toFixed(1)}`
                      : '種目が登録されていません'}
                  </span>
                </span>
                <span className={styles.slotReps}>
                  {formatDailyCount(s.myReps)}回
                </span>
                <span className={styles.slotRate}>
                  {formatRate(s.rate)}
                  <span className={styles.slotUnit}>pt/回</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className={base.distNote}>
          あなたの倍率は、これまでの記録から決めました。得意な種目は低く、苦手な種目は高くなります。
        </p>
      </div>

      {selected && (
        <div className={styles.inputWrap}>
          <MultiSetInput
            // 種目を替えたら入力欄を空に戻す（別の種目の回数で投稿しないように）
            key={selected.slot.id}
            unit="回"
            splits={RAID_SET_SPLITS}
            baseTotal={0}
            goal={null}
            goalLabel=""
            busy={busy}
            pointsPerRep={selected.rate}
            note={`${selectedEx?.name || selected.slot.label}として投稿され、フリーモードの記録にもなります。${
              selectedEx?.rule ? `ルール: ${selectedEx.rule}` : ''
            }`}
            onSubmit={handleSubmit}
          />
        </div>
      )}

      <div className={base.distCard}>
        <div className={base.distHead}>
          <span>
            <i className="fa-solid fa-people-group" /> みんなの貢献
          </span>
          <span className={base.distCount}>
            {state.activeCount}/{state.members.length} 人が参加
          </span>
        </div>
        <ul className={base.contribList}>
          {state.members.map((m) => (
            <li
              key={m.userId}
              className={`${base.contribRow} ${m.isMe ? base.contribMe : ''}`}
            >
              <span className={base.contribName}>{m.userName}</span>
              <span className={base.contribBarWrap}>
                <span
                  className={base.contribBar}
                  style={{
                    width: `${maxPoints > 0 ? (m.points / maxPoints) * 100 : 0}%`,
                  }}
                />
              </span>
              <span className={base.contribValue}>
                {formatPoints(m.points)}pt
                <span className={base.contribTarget}>
                  {' '}
                  {Math.round(m.share * 100)}%
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className={base.distNote}>
          並ぶのは今日ログインした人と、期間中に記録した人です。
        </p>
      </div>
    </div>
  );
}
