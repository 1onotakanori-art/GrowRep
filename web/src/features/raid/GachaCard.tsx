import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import type { FreeRaidState } from '../../lib/free-raid';
import {
  RAID_GACHA_COST,
  RAID_GACHA_OPEN_AT,
  RAID_GOLD_TITLE_CHANCE,
  RAID_ITEMS,
  RAID_RANKS,
  RAID_TITLES,
  RAID_TITLE_CHANCE,
  isGoldTitle,
  type RaidPrize,
} from '../../lib/raid-items';
import { RaidItemRefused } from '../../lib/raid-items-engine';
import CoinArt from './CoinArt';
import GachaReveal, { RankBadge, showOf } from './GachaReveal';
import ShakerArt from './ShakerArt';
import { prizePicture } from './gacha-pictures';
import score from '../../views/RaidScoreView.module.css';
import styles from './Gacha.module.css';

/** 「出るものと確率」の並び。ランクの高い順 */
const LINEUP = [
  ...RAID_ITEMS,
  {
    id: 'title',
    label: '称号',
    effect: `全${titleCount(false)}種。まだ持っていないものが出る`,
    rank: 'R' as const,
    chance: RAID_TITLE_CHANCE,
  },
  {
    id: 'title_gold',
    label: '金の称号',
    effect: `全${titleCount(true)}種。まだ持っていないものが出る`,
    rank: 'SSR' as const,
    chance: RAID_GOLD_TITLE_CHANCE,
  },
].sort((a, b) => RAID_RANKS.indexOf(b.rank) - RAID_RANKS.indexOf(a.rank));

function titleCount(gold: boolean): number {
  return Object.keys(RAID_TITLES).filter((t) => isGoldTitle(t) === gold).length;
}

/** コインで引くシェイカーガチャ。 */
export default function GachaCard({ state }: { state: FreeRaidState }) {
  const { isGuest } = useAuth();
  const { raidItems } = useData();
  const { toast } = useToast();
  const { coins } = state;
  const [busy, setBusy] = useState(false);
  const [prize, setPrize] = useState<RaidPrize | null>(null);
  // state の更新を待つ間の2度押しも止める
  const lock = useRef(false);
  const short = RAID_GACHA_COST - coins.total;
  const [open, setOpen] = useState(() => Date.now() >= RAID_GACHA_OPEN_AT);
  // 開いたままの画面でも、解禁の時刻になったら引けるようにする
  useEffect(() => {
    if (open) return;
    const check = () => setOpen(Date.now() >= RAID_GACHA_OPEN_AT);
    const id = window.setInterval(check, 10000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [open]);
  const closed = isGuest || state.waiting || !open;

  async function pull() {
    if (lock.current || short > 0 || closed) return;
    lock.current = true;
    setBusy(true);
    try {
      setPrize(await raidItems.pull());
    } catch (e) {
      toast(
        e instanceof RaidItemRefused
          ? e.message
          : '通信がうまくいきませんでした。引けていれば、下のアイテムに入っています',
        'error',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={score.card}>
      <div className={score.cardHead}>
        <span>
          <i className="fa-solid fa-bottle-water" /> シェイカーガチャ
        </span>
        <span className={styles.balance}>
          <CoinArt className={styles.balanceCoin} />
          {coins.total}枚
        </span>
      </div>
      <div className={styles.machine}>
        <ShakerArt className={styles.shaker} />
        <div className={styles.side}>
          <p className={styles.lead}>
            {open ? 'はずれなし。何が出るかお楽しみ。' : '景品を入れ替えています。もう少しお待ちください。'}
          </p>
          <button
            type="button"
            className={styles.pull}
            disabled={busy || short > 0 || closed}
            onClick={pull}
          >
            {busy ? (
              <i className="fa-solid fa-circle-notch spin" />
            ) : closed ? (
              isGuest ? (
                'ゲストは引けません'
              ) : open ? (
                '朝7:00から引けます'
              ) : (
                <>
                  <i className="fa-solid fa-lock" /> 準備中
                </>
              )
            ) : short > 0 ? (
              `あと${short}枚で引ける`
            ) : (
              `コイン${RAID_GACHA_COST}枚で振る`
            )}
          </button>
        </div>
      </div>
      <details className={styles.odds}>
        <summary>出るものと確率</summary>
        <ul>
          {LINEUP.map((i) => (
            <li key={i.id}>
              <RankBadge rank={i.rank} />
              <img src={prizePicture(i.id)} className={styles.picture} alt="" />
              <span>
                <strong>{i.label}</strong>
                {i.effect}
              </span>
              <b>{i.chance}%</b>
            </li>
          ))}
        </ul>
      </details>
      {prize && (
        <GachaReveal
          show={showOf(prize)}
          left={coins.total}
          onClose={() => setPrize(null)}
        />
      )}
    </div>
  );
}
