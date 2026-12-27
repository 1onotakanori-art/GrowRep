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
import ShakerArt from './ShakerArt';
import { gachaPictures, prizePicture } from './gacha-pictures';
import styles from './GachaReveal.module.css';

/** 演出に出すもの */
export interface GachaShow {
  rank: RaidRank;
  kind: string;
  name: string;
  effect: string;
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
      picture: prizePicture(item.id),
    };
  }
  const id = titleIdOf(prize) || '';
  const gold = isGoldTitle(id);
  return {
    rank,
    kind: gold ? '金の称号' : '称号',
    name: RAID_TITLES[id],
    effect: '下の「称号」で選ぶと、みんなの貢献で名前の上に付きます',
    picture: prizePicture(gold ? 'title_gold' : 'title'),
  };
}

interface Step {
  /** coin: コインが入る / open: ふたが開く / hush: 虹の前に、暗くなって止まる一瞬 */
  scene: 'coin' | 'shake' | 'open' | 'hush' | 'boss';
  /** 光の色 */
  tone: RaidRank;
  ms: number;
}
const step = (scene: Step['scene'], tone: RaidRank, ms: number): Step => ({ scene, tone, ms });
const COIN = step('coin', 'N', 450);

/** ランクごとの演出。低いランクの光から始まり、色が変わるほど上のランク。 */
const STEPS: Record<RaidRank, Step[]> = {
  N: [COIN, step('shake', 'N', 800), step('open', 'N', 350)],
  R: [COIN, step('shake', 'N', 600), step('shake', 'R', 750), step('open', 'R', 400)],
  SR: [
    COIN,
    step('shake', 'N', 500),
    step('shake', 'R', 600),
    step('shake', 'SR', 900),
    step('open', 'SR', 450),
  ],
  // 金までは SR と同じ。一瞬止まってから、3つ目の稲妻でシェイカーが虹色になる
  SSR: [
    COIN,
    step('shake', 'N', 400),
    step('shake', 'R', 450),
    step('shake', 'SR', 600),
    step('hush', 'SR', 260),
    step('shake', 'SSR', 1000),
    step('open', 'SSR', 400),
    step('boss', 'SSR', 1300),
  ],
};

const CONFETTI: Record<RaidRank, number> = { N: 0, R: 0, SR: 22, SSR: 40 };
const CONFETTI_COLORS = ['#ffd43b', '#f59f00', '#fff3bf', '#e8443a', '#ffffff'];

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
              // SR は金だけ、SSR は紅白も混ぜる
              background: CONFETTI_COLORS[i % (rank === 'SSR' ? 5 : 3)],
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

/** 光の色ごとの、シェイカーの色 */
const SHAKER_COLOR = { N: 'plain', R: 'plain', SR: 'gold', SSR: 'rainbow' } as const;

/** 稲妻。青で1本、金で2本、虹で3本目が真上から落ちる */
function Bolts({ count }: { count: number }) {
  return (
    <svg viewBox="0 0 320 320" className={styles.bolts} aria-hidden="true">
      <linearGradient id="gacha-rainbow" gradientUnits="userSpaceOnUse" x1="0" y1="-60" x2="0" y2="100">
        {['#ff8787', '#ffd43b', '#8ce99a', '#74c0fc', '#da9bff'].map((c, i) => (
          <stop key={c} offset={i / 4} stopColor={c} />
        ))}
      </linearGradient>
      {['M64 22 104 96 82 104 126 168', 'M262 30 214 104 238 112 196 170'].slice(0, count).map((d) => (
        <path key={d} d={d} />
      ))}
      {count > 2 && (
        <path d="M176-60 134 14 178 10 152 84" stroke="url(#gacha-rainbow)" strokeWidth="13" />
      )}
    </svg>
  );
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
  const now = steps[at];

  useEffect(() => {
    if (!now) return;
    const id = window.setTimeout(() => setAt(at + 1), now.ms);
    return () => window.clearTimeout(id);
  }, [now, at]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const tone = now ? now.tone : rank;
  const level = RAID_RANKS.indexOf(tone);
  return createPortal(
    <div
      className={`${styles.overlay} ${styles[`tone${tone}`]}`}
      // 途中で押したら、すぐ中身を見せる。続けて押しても中身を見ずに閉じないよう、閉じるのはボタンだけ
      onClick={() => now && setAt(steps.length)}
    >
      {now?.scene === 'coin' && (
        <div className={styles.shaking}>
          <img src={gachaPictures.gacha_coin_insert} className={styles.coinPicture} alt="" />
        </div>
      )}
      {now?.scene === 'hush' && (
        <div className={`${styles.shaking} ${styles.hush}`}>
          <ShakerArt className={styles.shaker} color="gold" />
        </div>
      )}
      {now?.scene === 'open' && (
        <div className={styles.shaking}>
          <span className={styles.aura} />
          {tone === 'SSR' && <span className={styles.halo} />}
          <span className={styles.burst} />
          <ShakerArt className={styles.shaker} color={SHAKER_COLOR[tone]} open />
        </div>
      )}
      {now?.scene === 'shake' && (
        <div className={styles.shaking} role="status" aria-label="シェイカーを振っています">
          {/* 色が変わるたびに、光と稲妻を出し直す */}
          <span key={`flash${at}`} className={at > 1 ? styles.flash : undefined} />
          <span className={styles.aura} />
          {tone === 'SSR' && <span className={styles.halo} />}
          {level > 0 && <Bolts key={`bolt${at}`} count={level} />}
          <div className={styles.shakerBox} style={{ '--amp': 1 + level * 0.25 } as CSSProperties}>
            <ShakerArt className={styles.shaker} color={SHAKER_COLOR[tone]} />
          </div>
          <p>押すと飛ばせます</p>
        </div>
      )}
      {now?.scene === 'boss' && (
        <div className={styles.cutin}>
          <span className={styles.flash} />
          <span className={styles.rays} />
          <span className={styles.halo} />
          <img src={gachaPictures.gacha_ssr_boss} className={styles.boss} alt="" />
          <strong className={styles.slam}>SSR</strong>
        </div>
      )}
      {!now && (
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
              {rank === 'SSR' && <span className={styles.halo} />}
              <img src={show.picture} className={styles.picture} alt="" />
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
