import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  formatPoints,
  laterBossOf,
  type FreeRaidRound,
  type FreeRaidState,
} from '../../lib/free-raid';
import BossArt, { defeatedOf } from './BossArt';
import { laterIntroPictures } from './LaterBossArt';
import { SecondBossShadow, bodyShadow, secondIntroPictures } from './SecondBossArt';
import styles from './NextFormIntro.module.css';

/** 倒れたボス → ひびが入る → 静まる → 割れる → 中から出てくる */
type Scene = 'fallen' | 'crack' | 'hush' | 'burst' | 'rise';
const STEPS: { scene: Scene; ms: number }[] = [
  { scene: 'fallen', ms: 1300 },
  { scene: 'crack', ms: 1500 },
  { scene: 'hush', ms: 450 },
  { scene: 'burst', ms: 1100 },
  { scene: 'rise', ms: 1500 },
];
/** 絵の読み込みを待つ長さの上限。通信が遅くても、ここで始める */
const LOAD_LIMIT_MS = 3000;

/** 割れ目。絵（800×600）の上の座標で、左右の切り口とひびの線に同じものを使う */
const CRACK = [
  [374, 0], [374, 92], [398, 170], [348, 246], [402, 330], [354, 412], [396, 486], [366, 556], [366, 600],
];
const cut = (side: number) =>
  `polygon(${[[side, 0], ...CRACK, [side, 600]]
    .map(([x, y]) => `${(x / 8).toFixed(2)}% ${(y / 6).toFixed(2)}%`)
    .join(',')})`;
const HALVES = [cut(0), cut(800)];
const CRACK_LINE = `M${CRACK.slice(1, -1).map((p) => p.join(' ')).join('L')}`;
const BRANCHES = ['M398 170L470 150L492 176', 'M348 246L268 262L246 236', 'M402 330L492 352L520 334', 'M354 412L286 436'];

const loaded = (src: string) =>
  new Promise<void>((done) => {
    const img = new Image();
    img.onload = img.onerror = () => done();
    img.src = src;
  });

/** 飛び散る餅のかけら。番号から決めるので、描き直しても飛ばない */
const SHARDS = Array.from({ length: 16 }, (_, i) => {
  const turn = ((i * 137) % 360) * (Math.PI / 180);
  const far = 130 + ((i * 53) % 90);
  return {
    '--x': `${Math.round(Math.cos(turn) * far)}px`,
    '--y': `${Math.round(Math.sin(turn) * far * 0.8 - 40)}px`,
    '--turn': `${180 + ((i * 71) % 400)}deg`,
    '--size': `${10 + ((i * 7) % 14)}px`,
  } as CSSProperties;
});

/** 倒した鏡餅が割れて、中から次の形態が出てくる演出。押せば飛ばせて、最後はボタンで閉じる。 */
export default function NextFormIntro({
  state,
  round,
  onSeen,
  onClose,
}: {
  state: FreeRaidState;
  /** 出てくる形態。見ていないあいだに倒されていれば、いまの形態より前のこともある */
  round: FreeRaidRound;
  /** 最後まで見たか、飛ばしたとき */
  onSeen: () => void;
  onClose: () => void;
}) {
  const last = round === state.round;
  const goal = state.kills.find((k) => k.round === round)?.goal ?? state.goal;
  const boss = laterBossOf(round);
  const kill = state.kills.find((k) => k.round === round - 1);
  // 倒したボスの絵がまだ届いていなければ、影を割る
  const picture = defeatedOf((round - 1) as FreeRaidRound);
  const defeated = picture ?? (bodyShadow ? { src: bodyShadow, scale: 0.92 } : null);
  const [ready, setReady] = useState(false);
  const [at, setAt] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? STEPS.length : 0,
  );
  /** 最後まで進んだら undefined */
  const step = at < STEPS.length ? STEPS[at] : undefined;
  const scene = step?.scene ?? 'end';

  useEffect(() => {
    let live = true;
    const next = round > 2 ? laterIntroPictures(round as 3 | 4) : secondIntroPictures;
    const srcs = [defeated?.src, ...next].filter((s): s is string => !!s);
    const start = () => live && setReady(true);
    Promise.all(srcs.map(loaded)).then(start);
    const id = window.setTimeout(start, LOAD_LIMIT_MS);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, []);
  useEffect(() => {
    if (!ready || !step) return;
    const id = window.setTimeout(() => setAt(at + 1), step.ms);
    return () => window.clearTimeout(id);
  }, [ready, step, at]);
  useEffect(() => {
    if (!step) onSeen();
  }, [step, onSeen]);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  const broken = scene === 'burst' || scene === 'rise' || scene === 'end';
  return createPortal(
    <div
      className={`${styles.overlay} ${styles[scene]} ${styles[`form${round}`] ?? ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${boss?.label} ${boss?.name}`}
      // 途中で押したら最後へ。続けて押しても閉じないよう、閉じるのはボタンだけ
      onClick={() => step && setAt(STEPS.length)}
    >
      {ready && (
        <div className={styles.stage}>
          {broken && <span className={styles.beam} />}
          {broken && (
            <div className={styles.second}>
              <BossArt round={round} form={1} pose="stand" className={styles.picture} />
              {step && round === 2 && <SecondBossShadow className={`${styles.picture} ${styles.shadow}`} />}
            </div>
          )}
          {scene !== 'rise' && scene !== 'end' && defeated && (
            <div className={styles.shell} style={{ scale: String(defeated.scale) }}>
              {HALVES.map((clipPath, i) => (
                <img
                  key={clipPath}
                  src={defeated.src}
                  alt=""
                  className={`${styles.picture} ${i ? styles.right : styles.left} ${picture ? '' : styles.shade}`}
                  style={{ clipPath }}
                />
              ))}
              {(scene === 'crack' || scene === 'hush') && (
                <svg viewBox="0 0 800 600" className={styles.cracks} aria-hidden="true">
                  <path d={CRACK_LINE} pathLength={1} />
                  {BRANCHES.map((d) => (
                    <path key={d} d={d} pathLength={1} className={styles.branch} />
                  ))}
                </svg>
              )}
            </div>
          )}
          {scene === 'burst' && (
            <>
              <span className={styles.flash} />
              {SHARDS.map((style, i) => (
                <i key={i} className={styles.shard} style={style} />
              ))}
            </>
          )}
        </div>
      )}
      <div className={styles.words}>
        {ready && scene === 'fallen' && kill && (
          <p className={styles.caption}>とどめ: {kill.finisher}</p>
        )}
        {scene === 'end' && (
          <div className={styles.title}>
            <p>{boss?.label}</p>
            <h2>{boss?.name}</h2>
            <p className={styles.hp}>体力 {formatPoints(goal)}pt</p>
            <button type="button" autoFocus onClick={onClose}>
              {!last ? '次へ' : state.cleared ? '閉じる' : '挑む'}
            </button>
          </div>
        )}
        {step && <p className={styles.skip}>押すと飛ばせます</p>}
      </div>
    </div>,
    document.body,
  );
}
