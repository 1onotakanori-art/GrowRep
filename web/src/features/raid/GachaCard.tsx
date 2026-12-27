import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import type { FreeRaidState } from '../../lib/free-raid';
import {
  RAID_GACHA_COST,
  RAID_GACHA_OPEN_AT,
  RAID_ITEMS,
  RAID_TITLES,
  RAID_TITLE_CHANCE,
  raidItemOf,
  titleIdOf,
  type RaidPrize,
} from '../../lib/raid-items';
import { RaidItemRefused } from '../../lib/raid-items-engine';
import CoinArt from './CoinArt';
import ShakerArt from './ShakerArt';
import score from '../../views/RaidScoreView.module.css';
import styles from './Gacha.module.css';

/** シェイカーを振る長さ（ミリ秒）。中身はもう決まって保存されている */
const SHAKE_MS = 1500;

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
          {RAID_ITEMS.map((i) => (
            <li key={i.id}>
              <i className={`fa-solid ${i.icon}`} aria-hidden="true" />
              <span>
                <strong>{i.label}</strong>
                {i.effect}
              </span>
              <b>{i.chance}%</b>
            </li>
          ))}
          <li>
            <i className="fa-solid fa-medal" aria-hidden="true" />
            <span>
              <strong>称号</strong>
              全{Object.keys(RAID_TITLES).length}種。まだ持っていないものが出る
            </span>
            <b>{RAID_TITLE_CHANCE}%</b>
          </li>
        </ul>
      </details>
      {prize && <PrizeModal prize={prize} left={coins.total} onClose={() => setPrize(null)} />}
    </div>
  );
}

function PrizeModal({
  prize,
  left,
  onClose,
}: {
  prize: RaidPrize;
  left: number;
  onClose: () => void;
}) {
  const [shaking, setShaking] = useState(true);
  const item = raidItemOf(prize);
  const title = titleIdOf(prize);

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const id = window.setTimeout(() => setShaking(false), still ? 0 : SHAKE_MS);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return createPortal(
    <div
      className={styles.overlay}
      // 振っている間に押したら、すぐ中身を見せる
      onClick={() => (shaking ? setShaking(false) : onClose())}
    >
      {shaking ? (
        <div className={styles.shaking} role="status" aria-label="シェイカーを振っています">
          <ShakerArt className={styles.bigShaker} />
          <p>シャカシャカ…</p>
        </div>
      ) : (
        <div
          className={styles.sheet}
          role="dialog"
          aria-modal="true"
          aria-label="ガチャの結果"
          onClick={(e) => e.stopPropagation()}
        >
          <div className={`${styles.stage} ${item?.id === 'snack' || title ? styles.rare : ''}`}>
            <span className={styles.rays} />
            <span className={styles.orb}>
              <i className={`fa-solid ${item ? item.icon : 'fa-medal'}`} />
            </span>
          </div>
          <p className={styles.kind}>{item ? 'アイテム' : '称号'}</p>
          <h2 className={styles.name}>{item ? item.label : title && RAID_TITLES[title]}</h2>
          <p className={styles.effect}>
            {item
              ? item.effect
              : '下の「称号」で選ぶと、みんなの貢献で名前の上に付きます'}
          </p>
          <button type="button" className={styles.pull} autoFocus onClick={onClose}>
            受け取る
          </button>
          <p className={styles.left}>残り {left}枚</p>
        </div>
      )}
    </div>,
    document.body,
  );
}
