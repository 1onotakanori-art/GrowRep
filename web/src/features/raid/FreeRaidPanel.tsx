import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { submitPosts } from '../../lib/posts';
import { sumSetValues } from '../../lib/multi-set';
import {
  formatDailyCount,
  formatDailyDateLabel,
} from '../../lib/daily-mission';
import {
  FREE_RAID_CHAIN_BONUS,
  FREE_RAID_CHAIN_MEMBERS,
  FREE_RAID_COIN_DAY,
  FREE_RAID_COIN_KILL,
  FREE_RAID_COIN_KINDS,
  FREE_RAID_COIN_KINDS_GOAL,
  FREE_RAID_COIN_LOGIN,
  FREE_RAID_COUNTER_RATE,
  FREE_RAID_END_DATE_KEY,
  FREE_RAID_LABEL,
  FREE_RAID_RALLY_BONUS,
  FREE_RAID_RALLY_MEMBERS,
  FREE_RAID_RECAST_DROP,
  FREE_RAID_RECAST_FLOOR,
  FREE_RAID_RECAST_HOURS,
  FREE_RAID_RECAST_POINTS,
  FREE_RAID_SLOTS,
  FREE_RAID_START_DATE_KEY,
  FREE_RAID_START_HOUR,
  FREE_RAID_STAGE_REGEN,
  FREE_RAID_WEAK_BONUS,
  attackPoints,
  boostAt,
  formatPoints,
  formatRate,
  freeRaidChainAt,
  freeRaidHpAt,
  isFreeRaidOpen,
  isLastRound,
  laterBossOf,
  regenPerHourAt,
  freeRaidRegenAt,
  rateAt,
  slotMultiplier,
  type FreeRaidSlotId,
  type FreeRaidState,
} from '../../lib/free-raid';
import {
  addPreviewPosts,
  runPreviewAction,
  type PreviewAction,
} from '../../lib/free-raid-preview';
import {
  RAID_GACHA_COST,
  RAID_GACHA_OPEN_LABEL,
  cheatAt,
  itemClock,
} from '../../lib/raid-items';
import BossStage, { type Hit } from './BossStage';
import AttackPad from './AttackPad';
import { formatSpan } from './ChainMeter';
import RecastBar from './RecastBar';
import { useRaidNow } from './useRaidNow';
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

/** 連鎖攻撃に替わる時刻の表示（12/28(月)の0:00）。 */
function chainStart(at: number): string {
  const jst = new Date(at + 9 * 60 * 60 * 1000);
  return `${formatDailyDateLabel(jst.toISOString().slice(0, 10))}の${jst.getUTCHours()}:${String(jst.getUTCMinutes()).padStart(2, '0')}`;
}

/** 年末年始レイドの画面（デイリータブ）。種目を選んで、そのまま記録できる。 */
export default function FreeRaidPanel({ state }: { state: FreeRaidState }) {
  const { user } = useAuth();
  const { freeExercises, reloadDailyMission } = useData();
  const { toast } = useToast();
  const { resolved } = useTheme();
  const now = useRaidNow(state);
  const boss = laterBossOf(state.round);
  const regenBase = regenPerHourAt(state.regen, now);
  // 連鎖攻撃の発動中は、種目のボタンに力がわいている見た目を付ける
  const buff = !!freeRaidChainAt(state, now)?.on;
  // チートデイの0ptの間。攻撃の前に分かるように、入力欄とボタンで知らせる
  const restingAt = (at: number) =>
    cheatAt(state.items, state.me.userId, itemClock(state.items, at))?.phase === 'rest';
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
      const at = state.preview ? state.asOf : Date.now();
      const chain = freeRaidChainAt(state, at);
      const pts = attackPoints(state, selected, sumSetValues(values), at);
      const left = freeRaidHpAt(state, at) - pts - (chain?.extra || 0);
      const resting = restingAt(at);
      toast(
        state.cleared
          ? `${formatPoints(pts)}pt を記録しました（ボスは討伐済み）`
          : resting
            ? 'チートデイ中なので0pt。回数とコインは付きます'
            : left <= 0
            ? isLastRound(state.round)
              ? `${formatPoints(pts)}pt のダメージで完全討伐！ おつかれさま 🎉`
              : `${formatPoints(pts)}pt のダメージで討伐！ しかし、鏡餅の様子が…`
            : `${chain?.mine ? '連鎖攻撃！ ' : ''}${selected.weak ? '弱点に' : ''}${formatPoints(pts)}pt のダメージ！（残り ${formatPoints(Math.ceil(left))}pt）`,
        left <= 0 ? 'success' : 'info',
      );
      await reloadDailyMission();
      // 体力が減るのと同時に揺らす。投稿した人がボスを見られる位置まで戻す
      if (!state.cleared) {
        setHit(resting ? null : { id: Date.now(), points: pts, chain: chain?.mine, round: state.round });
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
    const points = runPreviewAction(action, freeExercises);
    await reloadDailyMission();
    setHit(points > 0 && !state.cleared ? { id: Date.now(), points, round: state.round } : null);
  }

  return (
    <div className="fade-in">
      {/* 敵 → コマンド → 溜める → 攻撃 を、スクロールなしで1画面に収める */}
      <div className={`${styles.battle} ${resolved === 'dark' ? styles.battleDark : ''}`}>
        <BossStage state={state} now={now} hit={hit} />

        {/* 今日の弱点の印。弱点の種目のボタンの真上に置く */}
        <div className={styles.badges} aria-hidden="true">
          {state.slots.map((s) => (
            <span key={s.slot.id}>{s.weak && <span className={styles.badge}>弱点</span>}</span>
          ))}
        </div>

        <div
          className={`${styles.commands} ${buff ? styles.commandsBuff : ''}`}
          role="radiogroup" aria-label="種目">
          {state.slots.map((s) => {
            const on = selected?.slot.id === s.slot.id;
            const rate = formatRate(rateAt(state, s, now));
            return (
              <button
                key={s.slot.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${s.slot.label} 1回${rate}pt${s.weak ? ' 今日の弱点' : ''}`}
                disabled={!s.exerciseKey}
                className={`${styles.command} ${on ? styles.commandOn : ''}`}
                onClick={() => choose(s.slot.id)}
              >
                <span className={styles.commandPart}>{s.slot.part}</span>
                <span className={styles.commandName}>{s.slot.command}</span>
                <span className={styles.commandRate}>
                  {rate}
                  <span className={styles.commandUnit}>pt</span>
                </span>
                {s.recast < 1 && <RecastBar value={s.recast} />}
              </button>
            );
          })}
        </div>

        {state.waiting ? (
          <p className={styles.waiting}>
            <i className="fa-solid fa-clock" /> 今日の朝{FREE_RAID_START_HOUR}
            :00に始まります。それまでの投稿はポイントに入りません。時間になると、この画面が自動で切り替わります。
          </p>
        ) : (
          selected && (
            <AttackPad
              // 種目を替えたら空に戻す（別の種目の回数で攻撃しないように）
              key={selected.slot.id}
              pointsOf={(reps) => attackPoints(state, selected, reps, now)}
              busy={busy}
              resting={restingAt(now)}
              onAttack={handleSubmit}
            />
          )
        )}
      </div>

      {state.preview && (
        <div className={styles.preview}>
          <p>
            <i className="fa-solid fa-eye" /> 開始前の下見です。ここでの攻撃は練習で、記録には残りません。
          </p>
          <div className={styles.demo}>
            {PREVIEW_ACTIONS.map((a) => (
              <button key={a.id} type="button" onClick={() => runPreview(a.id)}>
                {a.id === 'before' && state.waiting ? '始まった後の画面' : a.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <details className={`${base.distCard} ${styles.details}`}>
        <summary>
          <span>
            <i className="fa-solid fa-circle-info" /> 倍率とルールをくわしく
          </span>
          <span className={base.distCount}>
            あなたの合計 {formatPoints(state.me.points)}pt
          </span>
        </summary>
        <ul className={styles.rates}>
          {state.slots.map((s) => (
            <li key={s.slot.id}>
              <span className={styles.rateName}>
                {s.slot.label}
                <span className={styles.rateSub}>
                  {s.exerciseKey
                    ? `種目 ×${formatRate(slotMultiplier(s.slot, now))} ・ あなた ×${s.personal.toFixed(1)}` +
                      (s.weak ? ` ・ 弱点 ×${FREE_RAID_WEAK_BONUS}` : '') +
                      (boostAt(state, s.slot.id, now) !== 1
                        ? ` ・ アイテム ×${formatRate(boostAt(state, s.slot.id, now))}`
                        : '') +
                      (s.recast < 1 ? ` ・ リキャスト ×${formatRate(s.recast)}` : '') +
                      (state.counter && !state.counter.blocked ? ` ・ 反撃 ×${formatRate(state.counter.now)}` : '') +
                      (!state.chainOn && state.today.rally ? ` ・ 総攻撃 ×${FREE_RAID_RALLY_BONUS}` : '')
                    : '種目が登録されていません'}
                </span>
              </span>
              <span className={styles.rateReps}>{formatDailyCount(s.myReps)}回</span>
              <span className={styles.ratePts}>
                {formatRate(s.rate)}
                <span className={styles.rateUnit}>pt/回</span>
              </span>
            </li>
          ))}
        </ul>
        {selectedEx && (
          <p className={base.distNote}>
            {selectedEx.name}として投稿され、フリーモードの記録にもなります。
            {selectedEx.rule && `ルール: ${selectedEx.rule}`}
          </p>
        )}
        <p className={base.distNote}>
          {formatDailyDateLabel(FREE_RAID_START_DATE_KEY)}の朝{FREE_RAID_START_HOUR}:00〜
          {formatDailyDateLabel(FREE_RAID_END_DATE_KEY)}の{state.dayCount}日間、
          好きな種目で攻撃して、全員で1体のボスを倒します。どの種目を選んでも、いくつやってもOK。
          ボスは筋トレ後の超回復で、1時間に{freeRaidRegenAt(state, now)}ptずつ体力が戻り{state.round === 1 && '、傷つくほどムキムキになり'}ます。
        </p>
        <p className={base.distNote}>
          {/* 個人倍率を全員1倍にしている間は、決め方の説明を出さない */}
          {state.members.some((m) => Object.values(m.power).some((p) => p !== 1)) &&
            'あなたの倍率は、これまでの記録から決めました。得意な種目は低く、苦手な種目は高くなります。'}
          弱点は毎日替わります。
          {state.chainOn
            ? `${formatSpan(state.chainMinutes)}のうちに${FREE_RAID_CHAIN_MEMBERS}人以上が攻撃すると連鎖攻撃になり、先に攻撃した人のぶんも含めて、その間の攻撃のダメージが×${FREE_RAID_CHAIN_BONUS}になります。`
            : `その日に${FREE_RAID_RALLY_MEMBERS}人以上が記録すると総攻撃になり、その日の全員のダメージが×${FREE_RAID_RALLY_BONUS}になります。${chainStart(state.chainFrom)}からは、${formatSpan(state.chainMinutes)}のうちに${FREE_RAID_CHAIN_MEMBERS}人以上が攻撃したときの連鎖攻撃に替わります。`}
        </p>
        {boss && (
          <p className={base.distNote}>
            {boss.label}の体力が
            {boss.edges.map((r) => formatPoints(state.goal * r)).join('、')}
            ptを切ると反撃し、その日の24:00まで、後の攻撃のダメージが全員×
            {boss.counterRates.map((r) => formatRate(r)).join('→')}になります。
            {boss.snackBlock === 1
              ? '差し入れが効いている間は、反撃を受けません。'
              : '差し入れが効いている間は、下がるぶんが半分になります。'}
            {boss.surge &&
              (boss.surge.planned
                ? `1/4の昼に倒れるペースより早く${boss.surge.edges.map((r) => formatPoints(state.goal * r)).join('、')}ptを切ると、1回ずつ、${boss.surge.hours}時間かけて最大${formatPoints(state.goal * boss.surge.heal)}pt回復します。`
                : `${formatPoints(state.goal * boss.surge.edges[0])}ptを切ると1回だけ、${boss.surge.hours}時間かけて${formatPoints(state.goal * boss.surge.heal)}pt回復します。`)}
          </p>
        )}
        {state.stageOn && state.round === 1 && (
          <p className={base.distNote}>
            残りの体力が{formatPoints(state.goal * 0.8)}、{formatPoints(state.goal * 0.6)}、
            {formatPoints(state.goal * 0.4)}、{formatPoints(state.goal * 0.2)}
            ptを切るごとに姿が変わり、超回復が速くなります（
            {FREE_RAID_STAGE_REGEN.map((r) => formatRate(r * regenBase)).join('→')}
            pt）。初めてその姿になったとき、ボスは1回だけ反撃し、その日の24:00まで、後の攻撃のダメージが全員×
            {FREE_RAID_COUNTER_RATE}になります。差し入れが効いている間は、反撃を受けません。
          </p>
        )}
        {state.recastOn && (
          <p className={base.distNote}>
            リキャスト: 同じ種目をやるほど、その種目の倍率がゆるく下がります。
            {FREE_RAID_SLOTS.map(
              (s) => `${s.label}${Math.round(FREE_RAID_RECAST_POINTS / slotMultiplier(s, now))}回`,
            ).join('、')}
            でそれぞれ{FREE_RAID_RECAST_DROP}下がり、×{FREE_RAID_RECAST_FLOOR}
            より下にはなりません。{FREE_RAID_RECAST_HOURS}時間で{FREE_RAID_RECAST_DROP}
            ずつ戻ります。ほかの種目には影響しません。
          </p>
        )}
        <p className={base.distNote}>
          コイン: その日最初にログインすると{FREE_RAID_COIN_LOGIN}枚、1回でも記録すると
          {FREE_RAID_COIN_DAY}枚、1日に{FREE_RAID_COIN_KINDS_GOAL}種目以上やるともう
          {FREE_RAID_COIN_KINDS}枚もらえます。第二形態を倒すと全員に{FREE_RAID_COIN_KILL[2]}枚、第三形態は{FREE_RAID_COIN_KILL[3]}枚です。
          {RAID_GACHA_OPEN_LABEL}から、「交換」のガチャを{RAID_GACHA_COST}枚で1回引けます。
        </p>
      </details>
    </div>
  );
}
