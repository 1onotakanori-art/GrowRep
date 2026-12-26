import { useEffect } from 'react';
import { useData } from '../../context/DataContext';
import {
  FREE_RAID_COIN_DAY,
  FREE_RAID_COIN_KINDS,
  FREE_RAID_COIN_KINDS_GOAL,
  FREE_RAID_COIN_LOGIN,
  FREE_RAID_RECAST_DROP,
  FREE_RAID_RECAST_HOURS,
  FREE_RAID_SLOTS,
  type FreeRaidState,
} from '../../lib/free-raid';
import { ViewHeader } from '../../components/ui';
import CoinArt from './CoinArt';
import HpChart from './HpChart';
import RecastBar from './RecastBar';
import SlotDot from './SlotDot';
import score from '../../views/RaidScoreView.module.css';
import styles from './RaidStatus.module.css';

/** 「ステータス」タブ。ボスの体力の推移、みんなのパワー、自分のコインとアイテム。 */
export default function RaidStatusPanel() {
  const { dailyMission, reloadDailyMission } = useData();
  const state = dailyMission?.freeRaid || null;
  const raidOn = !!state;

  // 開いたときに、ほかの人の攻撃も取り込む
  useEffect(() => {
    if (raidOn) reloadDailyMission();
  }, [raidOn, reloadDailyMission]);

  if (!state) return null;
  return (
    <div className="fade-in">
      <ViewHeader icon="fa-chart-line" title="ステータス" />
      <HpChart state={state} />
      <PowerCard state={state} />
      <CoinCard state={state} />
      <ItemCard />
    </div>
  );
}

function PowerCard({ state }: { state: FreeRaidState }) {
  const flat = state.members.every((m) =>
    FREE_RAID_SLOTS.every((s) => m.power[s.id] === 1 && m.recast[s.id] === 1),
  );
  return (
    <div className={score.card}>
      <div className={score.cardHead}>
        <span>
          <i className="fa-solid fa-hand-fist" /> みんなのパワー
        </span>
        <span className={score.count}>{state.recastOn ? 'いまの倍率' : '個人倍率'}</span>
      </div>
      <table className={styles.power}>
        <thead>
          <tr>
            <th scope="col">
              <span className={styles.srOnly}>名前</span>
            </th>
            {FREE_RAID_SLOTS.map((s) => (
              <th key={s.id} scope="col">
                <SlotDot id={s.id} />
                {s.command}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {state.members.map((m) => (
            <tr key={m.userId} className={m.isMe ? styles.powerMe : undefined}>
              <th scope="row">{m.userName}</th>
              {FREE_RAID_SLOTS.map((s) => {
                // リキャスト中は、いま実際に掛かる倍率を出す
                const cooling = m.recast[s.id] < 1;
                const p = m.power[s.id] * m.recast[s.id];
                return (
                  <td key={s.id}>
                    <span
                      className={p > 1 ? styles.high : p < 1 ? styles.low : styles.even}
                    >
                      {cooling ? p.toFixed(2) : p.toFixed(1)}
                      {cooling && <RecastBar value={m.recast[s.id]} />}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className={score.note}>
        {flat && 'いまは全員、どの種目も1.0倍です。'}
        {state.recastOn &&
          `やった種目は倍率が下がり、${FREE_RAID_RECAST_HOURS}時間で${FREE_RAID_RECAST_DROP}ずつ戻ります。棒は戻り具合です。`}
        並ぶのは今日ログインした人と、期間中に記録した人です。
      </p>
    </div>
  );
}

function CoinCard({ state }: { state: FreeRaidState }) {
  const { coins } = state;
  const left = FREE_RAID_COIN_KINDS_GOAL - coins.todayKinds;
  const rows = [
    { label: '今日のログイン', coin: FREE_RAID_COIN_LOGIN, done: coins.loginDone },
    { label: '今日の記録', coin: FREE_RAID_COIN_DAY, done: coins.todayDone },
    {
      label: `1日${FREE_RAID_COIN_KINDS_GOAL}種目以上${left > 0 ? `（あと${left}種目）` : ''}`,
      coin: FREE_RAID_COIN_KINDS,
      done: coins.kindsDone,
    },
  ];
  return (
    <div className={score.card}>
      <div className={score.cardHead}>
        <span>
          <i className="fa-solid fa-coins" /> コイン
        </span>
      </div>
      <div className={styles.coinRow}>
        <CoinArt className={styles.coinArt} />
        <p className={styles.coinTotal}>
          {coins.total}
          <span>枚</span>
        </p>
        <ul className={styles.coinToday}>
          {rows.map((r) => (
            <li key={r.label} className={r.done ? styles.coinDone : undefined}>
              <i className={`fa-${r.done ? 'solid fa-circle-check' : 'regular fa-circle'}`} />
              <span>{r.label}</span>
              <strong>{r.done ? 'もらった' : `+${r.coin}枚`}</strong>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** 交換が使えるようになったら、持っている数を並べる */
function ItemCard() {
  return (
    <div className={score.card}>
      <div className={score.cardHead}>
        <span>
          <i className="fa-solid fa-box-open" /> 持っているアイテム
        </span>
        <span className={score.count}>準備中</span>
      </div>
      <p className={score.empty}>使えるようになったら、ここに並びます。</p>
    </div>
  );
}
