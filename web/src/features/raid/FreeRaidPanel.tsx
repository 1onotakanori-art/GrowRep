import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { submitPosts } from '../../lib/posts';
import { RAID_SET_SPLITS, sumSetValues } from '../../lib/multi-set';
import {
  formatDailyCount,
  formatDailyDateLabel,
} from '../../lib/daily-mission';
import {
  FREE_RAID_END_DATE_KEY,
  FREE_RAID_LABEL,
  FREE_RAID_RALLY_BONUS,
  FREE_RAID_RALLY_MEMBERS,
  FREE_RAID_START_DATE_KEY,
  FREE_RAID_START_HOUR,
  FREE_RAID_WEAK_BONUS,
  formatPoints,
  formatRate,
  freeRaidHpAt,
  isFreeRaidOpen,
  roundPoints,
  type FreeRaidSlotId,
  type FreeRaidState,
} from '../../lib/free-raid';
import { loadFreeRaidConfig } from '../../lib/free-raid-engine';
import {
  addPreviewPosts,
  runPreviewAction,
  type PreviewAction,
} from '../../lib/free-raid-preview';
import BossStage, { type Hit } from './BossStage';
import MultiSetInput from '../daily/MultiSetInput';
import { ViewHeader } from '../../components/ui';
import base from '../../views/DailyMissionView.module.css';
import styles from './FreeRaid.module.css';

/** 最後に選んだ種目。投稿後の再読み込みや画面の行き来でも選び直さずに済むように */
const SLOT_KEY = 'growrep_free_raid_slot';

/** 下見のときだけ出る、練習用のボタン */
const PREVIEW_ACTIONS: { id: PreviewAction; label: string }[] = [
  { id: 'friends', label: '仲間2人が攻撃' },
  { id: 'big', label: '一気に2,000pt削る' },
  { id: 'sleep', label: '8時間進める' },
  { id: 'before', label: '朝7:00前の画面' },
  { id: 'reset', label: '最初に戻す' },
];

/** 年末年始レイドの画面（デイリータブ）。種目を選んで、そのまま記録できる。 */
export default function FreeRaidPanel({ state }: { state: FreeRaidState }) {
  const { user } = useAuth();
  const { freeExercises, reloadDailyMission } = useData();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [hit, setHit] = useState<Hit | null>(null);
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
    // 画面を開いたまま期間が終わった場合に備え、送信時にも確かめる
    if (!state.preview && !isFreeRaidOpen(new Date())) {
      toast(`${FREE_RAID_LABEL}は終了しました`, 'error');
      await reloadDailyMission();
      return false;
    }
    setBusy(true);
    try {
      if (state.preview) {
        addPreviewPosts(user.uid, selected.exerciseKey, values);
      } else {
        await submitPosts(user, selected.exerciseKey, values);
      }
      const pts = roundPoints(sumSetValues(values) * selected.rate);
      const left = freeRaidHpAt(state, state.preview ? state.asOf : Date.now()) - pts;
      toast(
        state.cleared
          ? `${formatPoints(pts)}pt を記録しました（ボスは討伐済み）`
          : left <= 0
            ? `${formatPoints(pts)}pt のダメージで討伐完了！ おつかれさま 🎉`
            : `${selected.weak ? '弱点に' : ''}${formatPoints(pts)}pt のダメージ！（残り ${formatPoints(Math.ceil(left))}pt）`,
        left <= 0 ? 'success' : 'info',
      );
      await reloadDailyMission();
      // 体力が減るのと同時に揺らす。投稿した人がボスを見られる位置まで戻す
      if (!state.cleared) {
        setHit({ id: Date.now(), points: pts });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return true;
    } catch {
      toast('投稿に失敗しました', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function runPreview(action: PreviewAction) {
    const points = runPreviewAction(action, freeExercises, await loadFreeRaidConfig());
    await reloadDailyMission();
    setHit(points > 0 && !state.cleared ? { id: Date.now(), points } : null);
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
        {formatDailyDateLabel(FREE_RAID_START_DATE_KEY)}の朝{FREE_RAID_START_HOUR}:00〜
        {formatDailyDateLabel(FREE_RAID_END_DATE_KEY)}の{state.dayCount}日間、
        <strong>好きな種目</strong>で攻撃して、全員で1体のボスを倒します。
        どの種目を選んでも、いくつやってもOK。ボスは筋トレ後の<strong>超回復</strong>で、
        時間がたつと少しずつ体力が戻り、<strong>傷つくほどムキムキ</strong>になります。
      </p>

      {state.preview && (
        <p className={styles.preview}>
          <i className="fa-solid fa-eye" /> 開始前の下見です。ここでの投稿は練習で、記録には残りません。
        </p>
      )}

      {state.waiting && (
        <p className={styles.preview}>
          <i className="fa-solid fa-clock" /> 今日の朝{FREE_RAID_START_HOUR}
          :00に始まります。それまでの投稿はポイントに入りません。時間になると、この画面が自動で切り替わります。
        </p>
      )}

      <BossStage state={state} hit={hit} />

      {state.preview && (
        <div className={styles.demo}>
          {PREVIEW_ACTIONS.map((a) => (
            <button key={a.id} type="button" onClick={() => runPreview(a.id)}>
              {a.id === 'before' && state.waiting ? '始まった後の画面' : a.label}
            </button>
          ))}
        </div>
      )}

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
                className={`${styles.slot} ${s.weak ? styles.slotWeak : ''} ${on ? styles.slotOn : ''}`}
                onClick={() => choose(s.slot.id)}
              >
                <span className={styles.slotPart}>{s.weak ? '弱点' : s.slot.part}</span>
                <span className={styles.slotName}>
                  {s.slot.label}
                  <span className={styles.slotSub}>
                    {s.exerciseKey
                      ? `種目 ×${formatRate(s.slot.multiplier)} ・ あなた ×${s.personal.toFixed(1)}`
                        + (s.weak ? ` ・ 弱点 ×${FREE_RAID_WEAK_BONUS}` : '')
                        + (state.today.rally ? ` ・ 総攻撃 ×${FREE_RAID_RALLY_BONUS}` : '')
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
          弱点は毎日替わります。その日に{FREE_RAID_RALLY_MEMBERS}人以上が記録すると総攻撃になり、
          先に記録した人のぶんも含めて、その日の全員のダメージが×{FREE_RAID_RALLY_BONUS}になります。
        </p>
      </div>

      {selected && !state.waiting && (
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
            <i className="fa-solid fa-scroll" /> 戦闘記録
          </span>
          <span className={base.distCount}>
            今日 {formatPoints(state.todayPoints)}pt
          </span>
        </div>
        {state.attacks.length === 0 ? (
          <p className={base.distNote}>まだ誰も攻撃していません。</p>
        ) : (
          <ul className={styles.log}>
            {state.attacks.map((a) => (
              <li key={a.id} className={a.isMe ? styles.logMe : undefined}>
                <span className={styles.logText}>
                  <strong>{a.userName}</strong> {a.label} {formatDailyCount(a.reps)}回
                  {a.weak && <span className={styles.logWeak}>弱点</span>}
                </span>
                <span className={styles.logPts}>{formatPoints(a.points)}pt</span>
              </li>
            ))}
          </ul>
        )}
      </div>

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
