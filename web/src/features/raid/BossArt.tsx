import { useEffect } from 'react';
import {
  FREE_RAID_BOSS_NAME,
  FREE_RAID_SLOTS,
  type FreeRaidBossForm,
  type FreeRaidSlotId,
} from '../../lib/free-raid';

/** 立ち姿、攻撃を受けた瞬間、超回復でプロテインを飲むところ。 */
export type BossPose = 'stand' | 'damage' | 'recovery';

// boss/ に置いた絵。1〜5 の立ち姿がそろっていれば、下の絵の代わりに使う
const files = import.meta.glob<string>('./boss/boss_*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const PREFIX: Record<BossPose, string> = {
  stand: 'boss_',
  damage: 'boss_damage_',
  recovery: 'boss_recovery_',
};
const DEFEATED = './boss/boss_defeated.png';
const hasPictures = [1, 2, 3, 4, 5].every((n) => files[`./boss/boss_${n}.png`]);

/**
 * 攻撃・超回復の絵はボスが立ち姿より大きめに描かれているので、
 * 切り替わった瞬間に大きさが跳ねないよう縮めて出す（足元が基準）。
 */
const POSE_SCALE: Record<Exclude<BossPose, 'stand'>, number[]> = {
  damage: [0.8, 0.88, 0.88, 0.95, 0.9],
  recovery: [0.8, 0.88, 0.92, 0.92, 0.88],
};

function pictureOf(form: FreeRaidBossForm, pose: BossPose): string | undefined {
  // 倒した姿の絵が無ければ、最終形態を暗くして傾ける（BossStage 側の見た目）
  if (form === 0) return files[DEFEATED] || files['./boss/boss_5.png'];
  return files[`./boss/${PREFIX[pose]}${form}.png`];
}

/** その姿の攻撃・超回復の絵があるか。無いときは立ち姿のまま動きだけ付ける。 */
export function hasPose(form: FreeRaidBossForm, pose: BossPose): boolean {
  return hasPictures && form !== 0 && !!pictureOf(form, pose);
}

/** 倒した姿の専用の絵があるか。あれば暗くも傾けもせず、そのまま見せる。 */
export const hasDefeatedPicture = hasPictures && !!files[DEFEATED];

const DEFEATED_SCALE = 0.82;

/** ボスが種目をやっている絵（boss_train_種目.png）。届いている種目だけを使う。姿によらず同じ絵 */
const trainingOf = (slot: FreeRaidSlotId) => files[`./boss/boss_train_${slot}.png`];
const TRAINING = FREE_RAID_SLOTS.map((s) => s.id).filter((id) => trainingOf(id));

/** 種目の絵をランダムに1つ選ぶ。続けて同じ絵は出さない。絵が1枚も無ければ null。 */
export function pickTraining(last: FreeRaidSlotId | null): FreeRaidSlotId | null {
  const pool = TRAINING.length > 1 ? TRAINING.filter((id) => id !== last) : TRAINING;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

/** 種目の絵を先に読み込んでおく（出る瞬間に間に合わせる）。 */
export function preloadTraining() {
  for (const id of TRAINING) new Image().src = trainingOf(id);
}

const LINE = '#b9ae95';
const INK = '#3a2f2a';

/** 片腕（ダブルバイセップスのポーズ）。右腕は左右を反転して使う。 */
function Arm() {
  return (
    <g>
      <ellipse cx="62" cy="120" rx="36" ry="17" fill="#ece6d8" />
      <ellipse cx="66" cy="103" rx="21" ry="16" fill="#f6f2e8" />
      <ellipse cx="36" cy="92" rx="14" ry="33" fill="#f0ebde" transform="rotate(8 36 92)" />
      <circle cx="42" cy="56" r="15" fill="#f6f2e8" />
      <circle cx="92" cy="116" r="21" fill="#f6f2e8" />
      <path
        d="M50 108Q66 92 82 108M32 54h18M34 61h14M78 124Q90 134 102 128"
        fill="none"
        stroke={LINE}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  );
}

function Face({ form }: { form: FreeRaidBossForm }) {
  const line = {
    fill: 'none',
    stroke: INK,
    strokeWidth: 4,
    strokeLinecap: 'round' as const,
  };
  if (form === 0) {
    return <path {...line} d="M143 64l9 9M152 64l-9 9M168 64l9 9M177 64l-9 9M151 86q9 -6 18 0" />;
  }
  return (
    <>
      <circle cx="149" cy="70" r="4" fill={INK} />
      <circle cx="171" cy="70" r="4" fill={INK} />
      <path {...line} d="M139 59l13 6M181 59l-13 6" />
      <path d="M147 79h26q-3 11 -13 11t-13 -11Z" fill={INK} />
      <path d="M151 80h18v4h-18Z" fill="#fff" />
      {form === 5 && <path d="M194 54q8 12 0 15q-8 -3 0 -15Z" fill="#85b7eb" />}
    </>
  );
}

/** 絵が無いときの腕の大きさ。姿が進むほど太くなる。 */
const ARM_SCALE: Record<FreeRaidBossForm, number> = {
  1: 0.72,
  2: 0.82,
  3: 0.92,
  4: 1.03,
  5: 1.14,
  0: 1.14,
};

/** ボス「マッスル鏡餅」。体力が減るほど傷つきながらムキムキになる。 */
export default function BossArt({
  form,
  pose,
  training = null,
  className,
}: {
  form: FreeRaidBossForm;
  pose: BossPose;
  /** 反撃中にやっている種目。あれば立ち姿の代わりに見せる */
  training?: FreeRaidSlotId | null;
  className?: string;
}) {
  // 攻撃した瞬間に絵が間に合うよう、今の姿の演出を先に読み込んでおく
  useEffect(() => {
    if (!hasPictures || form === 0) return;
    if (form === 5 && hasDefeatedPicture) new Image().src = files[DEFEATED];
    for (const p of ['damage', 'recovery'] as const) {
      const src = pictureOf(form, p);
      if (src) new Image().src = src;
    }
  }, [form]);

  if (hasPictures) {
    let scale = 1;
    if (form === 0) scale = hasDefeatedPicture ? DEFEATED_SCALE : 1;
    else if (training) scale = 1;
    else if (pose !== 'stand') scale = POSE_SCALE[pose][form - 1];
    return (
      <img
        src={
          (form !== 0 && training && trainingOf(training)) ||
          pictureOf(form, pose) ||
          pictureOf(form, 'stand')
        }
        style={{ scale: String(scale) }}
        width={800}
        height={600}
        className={className}
        alt={`ボスの${FREE_RAID_BOSS_NAME}`}
      />
    );
  }
  const cracks = form === 0 ? 5 : form;
  const arm = `translate(100 125) scale(${ARM_SCALE[form]}) translate(-100 -125)`;
  return (
    <svg viewBox="0 0 320 226" className={className} role="img" aria-label="ボスのマッスル鏡餅">
      <ellipse cx="160" cy="214" rx="104" ry="9" fill="#120e26" />
      <g>
        <g transform={arm}>
          <Arm />
        </g>
        <g transform={`translate(320 0) scale(-1 1) ${arm}`}>
          <Arm />
        </g>
        <ellipse cx="160" cy="180" rx="88" ry="36" fill="#f3efe4" />
        <path d="M74 188C92 220 228 220 246 188C228 206 92 206 74 188Z" fill="#d9d2c1" />
        <path
          d="M160 160v46M134 172q26 7 52 0M134 188q26 7 52 0M132 158q-7 26 5 46M188 158q7 26 -5 46"
          fill="none"
          stroke={LINE}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <ellipse cx="160" cy="128" rx="78" ry="36" fill="#fbf8ef" />
        <path
          d="M160 108v32M108 134q26 24 52 6q26 18 52 -6"
          fill="none"
          stroke={LINE}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <circle cx="160" cy="68" r="31" fill="#ef8a2b" />
        <path d="M131 56Q160 42 189 56L187 47Q160 33 133 47Z" fill="#c8322f" />
        <path d="M160 38C164 20 186 16 196 24C188 37 172 42 160 38Z" fill="#4d9a3a" />
        <Face form={form} />
        <g fill="none" stroke="#7d745f" strokeWidth="3" strokeLinecap="round">
          {cracks >= 2 && <path d="M96 172l12 8l-6 11l11 7" />}
          {cracks >= 3 && <path d="M226 170l-13 8l7 10l-11 8M204 106l-9 6l4 9" />}
          {cracks >= 4 && <path d="M112 108l10 8l-6 9M150 178l9 9l-7 9M60 96l8 8l-5 8" />}
        </g>
      </g>
    </svg>
  );
}
