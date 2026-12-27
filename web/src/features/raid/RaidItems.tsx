import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import {
  FREE_RAID_COUNTER_RATE,
  FREE_RAID_SLOTS,
  type FreeRaidSlotId,
  type FreeRaidState,
} from '../../lib/free-raid';
import {
  RAID_ITEMS,
  RAID_PROTEIN_BONUS,
  RAID_SNACK_BONUS,
  RAID_TITLES,
  isGoldTitle,
  itemCount,
  ownedTitles,
  proteinOn,
  snackOn,
  type RaidItem,
  type RaidItemId,
} from '../../lib/raid-items';
import { RaidItemRefused } from '../../lib/raid-items-engine';
import { getDailyBoundariesJST } from '../../lib/daily-mission';
import score from '../../views/RaidScoreView.module.css';
import styles from './Gacha.module.css';

/** 今日の終わりまで、あと何時間か（1時間を切ったら分）。 */
function untilMidnight(state: FreeRaidState): string {
  const left = getDailyBoundariesJST(state.dateKey).end.getTime() - state.asOf;
  const minutes = Math.max(1, Math.round(left / 60000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}時間` : `${minutes}分`;
}

/** 持っているアイテムと、いま効いているもの。 */
export function ItemCard({ state }: { state: FreeRaidState }) {
  const { isGuest } = useAuth();
  const { raidItems } = useData();
  const { toast } = useToast();
  const [open, setOpen] = useState<RaidItemId | null>(null);
  const [slot, setSlot] = useState<FreeRaidSlotId | null>(null);
  const [busy, setBusy] = useState(false);
  const { myItems, items, dateKey } = state;
  const me = state.me.userId;
  const owned = RAID_ITEMS.map((item) => ({ item, count: itemCount(myItems, item.id) })).filter(
    (r) => r.count > 0,
  );

  const snackBy = snackOn(items, dateKey);
  const countered = !!state.counter && !state.counter.blocked;
  const active = [
    ...(snackBy
      ? [
          `${snackBy === me ? 'あなた' : `${state.members.find((m) => m.userId === snackBy)?.userName || '仲間'}さん`}の差し入れで、全員 ${RAID_SNACK_BONUS}倍`,
        ]
      : []),
    ...FREE_RAID_SLOTS.filter((s) => proteinOn(items, me, s.id, dateKey)).map(
      (s) => `プロテインで、あなたの${s.label} ${RAID_PROTEIN_BONUS}倍`,
    ),
  ];

  /** その種目に使えない理由（使えるなら null） */
  function blocked(item: RaidItem, id: FreeRaidSlotId): string | null {
    if (item.id === 'protein') return proteinOn(items, me, id, dateKey) ? '効果中' : null;
    return state.me.recast[id] >= 1 ? '元どおり' : null;
  }

  function toggle(id: RaidItemId) {
    setOpen(open === id ? null : id);
    setSlot(null);
  }

  async function use(item: RaidItem) {
    if (busy) return;
    setBusy(true);
    try {
      await raidItems.spend(item.id, item.needsSlot ? slot : null);
      toast(`${item.label}を使いました`, 'success');
      setOpen(null);
      setSlot(null);
    } catch (e) {
      toast(
        e instanceof RaidItemRefused
          ? e.message
          : '通信がうまくいきませんでした。使えたかどうかは、残りの数で分かります',
        'error',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={score.card}>
      <div className={score.cardHead}>
        <span>
          <i className="fa-solid fa-box-open" /> 持っているアイテム
        </span>
      </div>
      {active.length > 0 && (
        <ul className={styles.active} aria-label="いま効いているもの">
          {active.map((text) => (
            <li key={text}>
              <i className="fa-solid fa-bolt" aria-hidden="true" /> {text}
              <span>今日の24:00まで</span>
            </li>
          ))}
        </ul>
      )}
      {countered && (
        <p className={styles.countered}>
          <i className="fa-solid fa-burst" aria-hidden="true" /> ボスの反撃で、全員のダメージが
          {FREE_RAID_COUNTER_RATE}倍
          <span>今日の24:00まで。だれかの差し入れで打ち消せます</span>
        </p>
      )}
      {owned.length === 0 ? (
        <p className={score.empty}>まだありません。「交換」のガチャで手に入ります。</p>
      ) : (
        <ul className={styles.items}>
          {owned.map(({ item, count }) => {
            const on = open === item.id;
            const taken = item.id === 'snack' && snackBy;
            return (
              <li key={item.id}>
                <div className={styles.item}>
                  <i className={`fa-solid ${item.icon}`} aria-hidden="true" />
                  <span className={styles.itemText}>
                    <strong>
                      {item.label}
                      <b>×{count}</b>
                    </strong>
                    {item.effect}
                  </span>
                  <button
                    type="button"
                    className={styles.use}
                    aria-expanded={on}
                    disabled={!!taken || state.waiting || isGuest}
                    onClick={() => toggle(item.id)}
                  >
                    {taken ? '効果中' : on ? '閉じる' : '使う'}
                  </button>
                </div>
                {on && (
                  <div className={styles.useBox}>
                    {item.needsSlot && (
                      <div className={styles.slots} role="radiogroup" aria-label="使う種目">
                        {FREE_RAID_SLOTS.map((s) => {
                          const why = blocked(item, s.id);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              role="radio"
                              aria-checked={slot === s.id}
                              disabled={!!why}
                              onClick={() => setSlot(s.id)}
                            >
                              {s.label}
                              {why && <span>{why}</span>}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {item.id !== 'massage' && (
                      <p>
                        使った後の攻撃に効きます。今日の24:00まで、あと{untilMidnight(state)}です。
                      </p>
                    )}
                    <button
                      type="button"
                      className={styles.confirm}
                      disabled={busy || (item.needsSlot && !slot)}
                      onClick={() => use(item)}
                    >
                      {busy ? (
                        <i className="fa-solid fa-circle-notch spin" />
                      ) : !item.needsSlot ? (
                        'みんなに差し入れる'
                      ) : slot ? (
                        `${FREE_RAID_SLOTS.find((s) => s.id === slot)?.label}に使う`
                      ) : (
                        '種目を選ぶ'
                      )}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** 集めた称号。押すと名前に付き、もう一度押すと外れる。 */
export function TitleCard({ state }: { state: FreeRaidState }) {
  const { raidItems } = useData();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const owned = ownedTitles(state.myItems);
  const all = Object.keys(RAID_TITLES);

  async function choose(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      await raidItems.setTitle(state.myItems.title === id ? null : id);
    } catch {
      toast('称号を替えられませんでした', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={score.card}>
      <div className={score.cardHead}>
        <span>
          <i className="fa-solid fa-medal" /> 称号
        </span>
        <span className={score.count}>
          {owned.length}/{all.length}
        </span>
      </div>
      <div className={styles.titles}>
        {all.map((id) =>
          owned.includes(id) ? (
            <button
              key={id}
              type="button"
              className={isGoldTitle(id) ? styles.gold : undefined}
              aria-pressed={state.myItems.title === id}
              disabled={busy}
              onClick={() => choose(id)}
            >
              {RAID_TITLES[id]}
            </button>
          ) : (
            <span key={id} aria-label="まだ持っていない称号">
              ？？？
            </span>
          ),
        )}
      </div>
      <p className={score.note}>
        {owned.length > 0
          ? '押すと、「記録」のみんなの貢献で、名前の上に付きます。'
          : 'ガチャで手に入ると、ここに並びます。'}
      </p>
    </div>
  );
}
