import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  RAID_RANKS,
  RAID_TITLES,
  isGoldTitle,
  prizeRank,
  raidItemOf,
  titleIdOf,
  type RaidPrize,
  type RaidRank,
} from '../../lib/raid-items';
import BossArt from './BossArt';
import ShakerArt from './ShakerArt';
import { gachaPictures } from './gacha-pictures';
import styles from './GachaReveal.module.css';

/** 演出に出すもの */
export interface GachaShow {
  rank: RaidRank;
  kind: string;
  name: string;
  effect: string;
  icon: string;
  picture?: string;
}

/** 引いた景品を、演出に出す形にする。 */
export function showOf(prize: RaidPrize): GachaShow {
  const rank = prizeRank(prize);
  const item = raidItemOf(prize);
  if (item) {
    return {
      rank,
      kind: 'アイテム',
      name: item.label,
      effect: item.effect,
      icon: item.icon,
      picture: gachaPictures[`gacha_item_${item.id}`],
    };
  }
  const id = titleIdOf(prize) || '';
  const gold = isGoldTitle(id);
  return {
    rank,
    kind: gold ? '金の称号' : '称号',
    name: RAID_TITLES[id],
    effect: '下の「称号」で選ぶと、みんなの貢献で名前の上に付きます',
    icon: gold ? 'fa-crown' : 'fa-medal',
    picture: gachaPictures[gold ? 'gacha_item_title_gold' : 'gacha_item_title'],
  };
}

interface Step {
  scene: 'shake' | 'dark' | 'boss';
  /** 光の色 */
  tone: RaidRank;
  ms: number;
}
const shake = (tone: RaidRank, ms: number): Step => ({ scene: 'shake', tone, ms });

/** ランクごとの演出。低いランクの光から始まり、色が変わるほど上のランク。 */
const STEPS: Record<RaidRank, Step[]> = {
  N: [shake('N', 1200)],
  R: [shake('N', 700), shake('R', 900)],
  SR: [shake('N', 600), shake('R', 700), shake('SR', 1100)],
  SSR: [
    shake('N', 550),
    shake('R', 600),
    shake('SR', 650),
    shake('SSR', 500),
    { scene: 'dark', tone: 'SSR', ms: 300 },
    { scene: 'boss', tone: 'SSR', ms: 1300 },
  ],
};

const CONFETTI: Record<RaidRank, number> = { N: 0, R: 0, SR: 22, SSR: 40 };
const CONFETTI_COLORS = ['#ffd43b', '#f59f00', '#fff3bf', '#ff8787', '#74c0fc', '#b197fc'];

export function RankBadge({ rank }: { rank: RaidRank }) {
  return <span className={`${styles.badge} ${styles[`badge${rank}`]}`}>{rank}</span>;
}

/** 紙吹雪。位置は番号から決めるので、描き直しても飛ばない */
function Confetti({ rank }: { rank: RaidRank }) {
  return (
    <div className={styles.confetti} aria-hidden="true">
      {Array.from({ length: CONFETTI[rank] }, (_, i) => (
        <i
          key={i}
          style={
            {
              left: `${(i * 37) % 100}%`,
              // SR は金だけ、SSR は色とりどり
              background: CONFETTI_COLORS[i % (rank === 'SSR' ? 6 : 3)],
              animationDelay: `${((i * 53) % 90) / 100}s`,
              animationDuration: `${1.9 + ((i * 29) % 12) / 10}s`,
              '--turn': `${180 + ((i * 71) % 540)}deg`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

function Bolts({ count }: { count: number }) {
  return (
    <svg viewBox="0 0 320 320" className={styles.bolts} aria-hidden="true">
      {['M64 22 104 96 82 104 126 168', 'M262 30 214 104 238 112 196 170'].slice(0, count).map((d) => (
        <path key={d} d={d} />
      ))}
      {count > 2 && <path d="M22 214 82 204 74 226 122 214M300 220 240 206 248 230 200 216" />}
    </svg>
  );
}

function BossPicture() {
  const picture = gachaPictures.gacha_ssr_boss;
  if (picture) return <img src={picture} className={styles.boss} alt="" />;
  return <BossArt form={3} pose="recovery" className={styles.boss} />;
}

/** 引いたときの演出。中身はもう決まって保存されているので、いつ飛ばしても閉じてもよい。 */
export default function GachaReveal({
  show,
  left,
  onClose,
}: {
  show: GachaShow;
  left: number;
  onClose: () => void;
}) {
  const { rank } = show;
  const steps = STEPS[rank];
  const [at, setAt] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? steps.length : 0,
  );
  const step = steps[at];

  useEffect(() => {
    if (!step) return;
    const id = window.setTimeout(() => setAt(at + 1), step.ms);
    return () => window.clearTimeout(id);
  }, [step, at]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const tone = step ? step.tone : rank;
  const level = RAID_RANKS.indexOf(tone);
  return createPortal(
    <div
      className={`${styles.overlay} ${styles[`tone${tone}`]}`}
      // 途中で押したら、すぐ中身を見せる。続けて押しても中身を見ずに閉じないよう、閉じるのはボタンだけ
      onClick={() => step && setAt(steps.length)}
    >
      {step?.scene === 'shake' && (
        <div className={styles.shaking} role="status" aria-label="シェイカーを振っています">
          {/* 色が変わるたびに、光と稲妻を出し直す */}
          <span key={`flash${at}`} className={at > 0 ? styles.flash : undefined} />
          <span className={styles.aura} />
          {level > 0 && <Bolts key={`bolt${at}`} count={level} />}
          <div className={styles.shakerBox} style={{ '--amp': 1 + level * 0.25 } as CSSProperties}>
            <ShakerArt className={styles.shaker} gold={level >= 2} />
          </div>
          <p>押すと飛ばせます</p>
        </div>
      )}
      {step?.scene === 'boss' && (
        <div className={styles.cutin}>
          <span className={styles.flash} />
          <span className={styles.rays} />
          <BossPicture />
          <strong className={styles.slam}>SSR</strong>
        </div>
      )}
      {!step && (
        <>
          <Confetti rank={rank} />
          <div
            className={`${styles.sheet} ${styles[`sheet${rank}`]}`}
            role="dialog"
            aria-modal="true"
            aria-label="ガチャの結果"
          >
            <div className={styles.stage}>
              {level > 0 && <span className={styles.rays} />}
              {show.picture ? (
                <img src={show.picture} className={styles.picture} alt="" />
              ) : (
                <span className={styles.orb}>
                  <i className={`fa-solid ${show.icon}`} />
                </span>
              )}
            </div>
            <p className={styles.kind}>
              <RankBadge rank={rank} />
              {show.kind}
            </p>
            <h2 className={styles.name}>{show.name}</h2>
            <p className={styles.effect}>{show.effect}</p>
            <button type="button" className={styles.take} autoFocus onClick={onClose}>
              受け取る
            </button>
            <p className={styles.left}>残り {left}枚</p>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
