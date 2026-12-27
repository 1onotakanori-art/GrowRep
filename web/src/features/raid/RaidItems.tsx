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
  RAID_CHEAT_BONUS,
  RAID_CHEAT_BOOST_HOURS,
  RAID_CHEAT_REST_HOURS,
  RAID_CREATINE_BONUS,
  RAID_ITEMS,
  RAID_PROTEIN_BONUS,
  RAID_SLEEP_BONUS,
  RAID_SLEEP_HOUR,
  RAID_SNACK_BONUS,
  RAID_TITLES,
  RAID_WATER_BONUS,
  activeItems,
  cheatAt,
  checkUse,
  effectSpan,
  isGoldTitle,
  itemClock,
  itemCount,
  ownedTitles,
  proteinOn,
  raidItemOf,
  snackOn,
  type RaidItem,
  type RaidItemError,
  type RaidItemId,
} from '../../lib/raid-items';
import { RaidItemRefused } from '../../lib/raid-items-engine';
import { getDailyDateKeyJST } from '../../lib/daily-mission';
import { formatSpan } from './ChainMeter';
import { prizePicture } from './gacha-pictures';
import { useRaidNow } from './useRaidNow';
import score from '../../views/RaidScoreView.module.css';
import styles from './Gacha.module.css';

const HOUR_MS = 60 * 60 * 1000;
const jstDay = (at: number) => getDailyDateKeyJST(new Date(at));

/** 終わる時刻。日の変わり目は「24:00」、今日でなければ日付も付ける（12/30の24:00）。 */
function untilLabel(at: number, now: number): string {
  const until = Math.floor(at / 60000) * 60000;
  // 24:00 ちょうどは、その前の日の終わりとして出す
  const day = jstDay(until - 1);
  const jst = new Date(until + 9 * HOUR_MS);
  const [h, m] = [jst.getUTCHours(), jst.getUTCMinutes()];
  const time = h || m ? `${h}:${String(m).padStart(2, '0')}` : '24:00';
  if (day === jstDay(now)) return `今日の${time}`;
  if (day === jstDay(now + 24 * HOUR_MS)) return `明日の${time}`;
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8))}の${time}`;
}

/** 使えないときに、「使う」の代わりに出す言葉 */
const LOCKED: Partial<Record<RaidItemError, string>> = {
  active: '効果中',
  night: `夜${RAID_SLEEP_HOUR}時から`,
  late: '終了',
};

/** 持っているアイテムと、いま効いているもの。 */
export function ItemCard({ state }: { state: FreeRaidState }) {
  const { isGuest } = useAuth();
  const { raidItems } = useData();
  const { toast } = useToast();
  const [open, setOpen] = useState<RaidItemId | null>(null);
  const [slot, setSlot] = useState<FreeRaidSlotId | null>(null);
  const [busy, setBusy] = useState(false);
  const { myItems, items } = state;
  const me = state.me.userId;
  const now = itemClock(items, useRaidNow(state));
  const owned = RAID_ITEMS.map((item) => ({ item, count: itemCount(myItems, item.id) })).filter(
    (r) => r.count > 0,
  );

  const snackBy = snackOn(items, now);
  const countered = !!state.counter && !state.counter.blocked;
  const cheat = cheatAt(items, me, now);
  const active: { text: string; until: number; note?: string }[] = [
    ...(cheat
      ? [
          cheat.phase === 'rest'
            ? {
                text: 'チートデイで、いまは0pt',
                until: cheat.until,
                note: `。そのあと${RAID_CHEAT_BOOST_HOURS}時間は${RAID_CHEAT_BONUS}倍`,
              }
            : { text: `チートデイで、あなたの全種目 ${RAID_CHEAT_BONUS}倍`, until: cheat.until },
        ]
      : []),
    ...(snackBy
      ? [
          {
            text: `${snackBy === me ? 'あなた' : `${state.members.find((m) => m.userId === snackBy)?.userName || '仲間'}さん`}の差し入れで、全員 ${RAID_SNACK_BONUS}倍`,
            until: effectSpan({ item: 'snack', at: now }).until,
          },
        ]
      : []),
    ...activeItems(items, me, now).flatMap(({ item, slot: on, from, until }) => {
      const label = raidItemOf(item)?.label;
      if (item === 'protein') {
        const name = FREE_RAID_SLOTS.find((s) => s.id === on)?.label;
        return [{ text: `プロテインで、あなたの${name} ${RAID_PROTEIN_BONUS}倍`, until }];
      }
      if (item === 'water') {
        return [{ text: `${label}で、あなたの全種目 ${RAID_WATER_BONUS}倍`, until }];
      }
      if (item === 'creatine') {
        return [{ text: `${label}で、あなたの全種目 ${RAID_CREATINE_BONUS}倍`, until }];
      }
      if (item === 'sleep' && (from > now || state.me.slept)) {
        const day = from > now ? '明日' : '今日';
        return [{ text: `${label}で、${day}の最初の攻撃 ${RAID_SLEEP_BONUS}倍`, until }];
      }
      return [];
    }),
  ];

  /** その種目に使えない理由（使えるなら null） */
  function blocked(item: RaidItem, id: FreeRaidSlotId): string | null {
    if (item.id === 'protein') return proteinOn(items, me, id, now) ? '効果中' : null;
    return state.me.recast[id] >= 1 ? '元どおり' : null;
  }

  /** 使う前に知らせること */
  function hint(item: RaidItem): string | null {
    const { until } = effectSpan({ item: item.id, at: now });
    if (item.id === 'massage') return null;
    if (item.id === 'cheatday') {
      const rest = untilLabel(now + RAID_CHEAT_REST_HOURS * HOUR_MS, now);
      return `${rest}までは、攻撃しても0ptです（回数とコインは付きます）。そこから${untilLabel(until, now)}までが${RAID_CHEAT_BONUS}倍。途中でやめることはできません。`;
    }
    if (item.id === 'sleep') return '明日の最初の攻撃に効きます。何時に攻撃しても大丈夫です。';
    return `使った後の攻撃に、${untilLabel(until, now)}まで効きます。`;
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
          {active.map(({ text, until, note }) => (
            <li key={text}>
              <i className="fa-solid fa-bolt" aria-hidden="true" /> {text}
              <span>
                {untilLabel(until, now)}まで
                {until - now < 12 * HOUR_MS &&
                  `（残り${formatSpan(Math.max(1, Math.ceil((until - now) / 60000)))}）`}
                {note}
              </span>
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
            // 種目を選ぶものは、選ぶところで種目ごとに確かめる
            const why = checkUse(items, me, myItems.nextUse, item.id, null, now);
            const locked = why && LOCKED[why];
            return (
              <li key={item.id}>
                <div className={styles.item}>
                  <img src={prizePicture(item.id)} className={styles.picture} alt="" />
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
                    disabled={!!locked || state.waiting || isGuest}
                    onClick={() => toggle(item.id)}
                  >
                    {locked ? locked : on ? '閉じる' : '使う'}
                  </button>
                </div>
                {on && !locked && (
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
                    {hint(item) && <p>{hint(item)}</p>}
                    <button
                      type="button"
                      className={styles.confirm}
                      disabled={busy || (item.needsSlot && !slot)}
                      onClick={() => use(item)}
                    >
                      {busy ? (
                        <i className="fa-solid fa-circle-notch spin" />
                      ) : item.id === 'snack' ? (
                        'みんなに差し入れる'
                      ) : !item.needsSlot ? (
                        `${item.label}を使う`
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
