import { useEffect } from 'react';
import {
  bossName,
  type FreeRaidBossForm,
  type FreeRaidRound,
} from '../../lib/free-raid';
import type { BossPose } from './BossArt';
import { bodyShadow } from './SecondBossArt';
import styles from './LaterBossArt.module.css';

/** 第三形態「鋼・鏡餅」と、最終形態「極・鏡餅」。 */
type LaterRound = Exclude<FreeRaidRound, 1 | 2>;

// boss/ に boss3_1 / boss4_1 を置くと、その形態は影ではなく絵で出る
const files = import.meta.glob<string>('./boss/boss[34]_*.{png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const pictures: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url]),
);

/** 絵がまだ届いていないか。その間は、光をまとった黒い影で出す */
export const isShadow = (round: LaterRound): boolean => !pictures[`boss${round}_1`];

/** 立ち姿より大きく描かれた絵を、頭の大きさがそろうように縮める（足元が基準） */
const POSE_SCALE: Record<LaterRound, Record<BossPose | 'defeated', number>> = {
  3: { stand: 1, damage: 1, recovery: 0.9, defeated: 0.94 },
  4: { stand: 1, damage: 1, recovery: 0.92, defeated: 0.82 },
};

/** 絵が欠けていても、近い絵で動く（攻撃と本気の姿は立ち姿、討伐は立ち姿を暗くして傾ける） */
function pictureOf(round: LaterRound, form: FreeRaidBossForm, pose: BossPose) {
  const of = (name: string | number) => pictures[`boss${round}_${name}`];
  if (form === 0) return of('defeated') || of(1);
  if (pose !== 'stand') return of(pose) || of(1);
  return of(form) || (form > 2 && of(2)) || of(1);
}

/** 攻撃・超回復の絵があるか。影のうちは、動きだけを付ける。 */
export const hasLaterPose = (round: LaterRound, pose: BossPose): boolean =>
  pose === 'stand' || !!pictures[`boss${round}_${pose}`];

/** 倒した姿の絵。無ければ null */
export function laterDefeated(round: LaterRound): { src: string; scale: number } | null {
  const src = pictures[`boss${round}_defeated`];
  return src ? { src, scale: POSE_SCALE[round].defeated } : null;
}
/** 演出の前に読み込んでおく絵 */
export const laterIntroPictures = (round: LaterRound) => [
  isShadow(round) ? bodyShadow : pictures[`boss${round}_1`],
];

export default function LaterBossArt({
  round,
  form,
  pose,
  className = '',
}: {
  round: LaterRound;
  form: FreeRaidBossForm;
  pose: BossPose;
  className?: string;
}) {
  // 攻撃や姿の切り替わりに間に合うよう、先に読み込んでおく
  useEffect(() => {
    Object.entries(pictures).forEach(([name, src]) => {
      if (src && name.startsWith(`boss${round}_`)) new Image().src = src;
    });
  }, [round]);
  const shadow = isShadow(round);
  const scale = POSE_SCALE[round][form === 0 && laterDefeated(round) ? 'defeated' : pose];
  const img = (
    <img
      src={shadow ? bodyShadow : pictureOf(round, form, pose)}
      style={shadow ? undefined : { scale: String(scale), transformOrigin: '50% 95%' }}
      width={800}
      height={600}
      className={shadow ? styles.body : className}
      alt={`ボスの${bossName(round)}`}
    />
  );
  if (!shadow) return img;
  return (
    <span
      className={`${className} ${styles.shadow} ${round === 4 ? styles.gold : ''} ${form > 1 ? styles.strong : ''}`}
    >
      <i className={styles.halo} />
      {img}
    </span>
  );
}
