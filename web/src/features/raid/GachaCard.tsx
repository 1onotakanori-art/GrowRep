import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import type { FreeRaidState } from '../../lib/free-raid';
import {
  RAID_GACHA_COST,
  RAID_GACHA_OPEN_AT,
  RAID_GACHA_OPEN_LABEL,
  RAID_RANKS,
  rankChance,
  type RaidPrize,
} from '../../lib/raid-items';
import { RaidItemRefused } from '../../lib/raid-items-engine';
import CoinArt from './CoinArt';
import GachaReveal, { RankBadge, showOf } from './GachaReveal';
import ShakerArt from './ShakerArt';
import score from '../../views/RaidScoreView.module.css';
import styles from './Gacha.module.css';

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
                  <i className="fa-solid fa-lock" /> {RAID_GACHA_OPEN_LABEL}に解禁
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
      <ul className={styles.odds} aria-label="ランクごとの確率">
        {[...RAID_RANKS].reverse().map((rank) => (
          <li key={rank}>
            <RankBadge rank={rank} />
            <b>{rankChance(rank)}%</b>
          </li>
        ))}
      </ul>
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
