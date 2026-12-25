import { FREE_RAID_BOSS_NAME, type FreeRaidBossMood } from '../../lib/free-raid';

const LEVEL: Record<FreeRaidBossMood, number> = {
  fresh: 1,
  hurt: 2,
  cracked: 3,
  weak: 4,
  down: 5,
};

// boss/ に boss_1.png〜boss_5.png がそろっていれば、下の絵の代わりに使う
const files = import.meta.glob<string>('./boss/boss_[1-5].png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const pictures = [1, 2, 3, 4, 5].map((n) => files[`./boss/boss_${n}.png`]);
const hasPictures = pictures.every(Boolean);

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

function Face({ mood }: { mood: FreeRaidBossMood }) {
  const line = {
    fill: 'none',
    stroke: INK,
    strokeWidth: 4,
    strokeLinecap: 'round' as const,
  };
  if (mood === 'down') {
    return <path {...line} d="M143 64l9 9M152 64l-9 9M168 64l9 9M177 64l-9 9M151 86q9 -6 18 0" />;
  }
  const eyes = (
    <>
      <circle cx="149" cy="70" r="4" fill={INK} />
      <circle cx="171" cy="70" r="4" fill={INK} />
    </>
  );
  if (mood === 'weak') {
    return (
      <>
        {eyes}
        <path {...line} d="M140 64l12 -4M180 64l-12 -4M150 85q5 -6 10 0t10 0" />
        <path d="M194 54q8 12 0 15q-8 -3 0 -15Z" fill="#85b7eb" />
      </>
    );
  }
  return (
    <>
      {eyes}
      <path {...line} d="M139 59l13 6M181 59l-13 6" />
      <path d="M147 79h26q-3 11 -13 11t-13 -11Z" fill={INK} />
      <path d="M151 80h18v4h-18Z" fill="#fff" />
    </>
  );
}

/** ボス「マッスル鏡餅」。二段の餅が胸筋と腹筋、橙が頭。体力が減るとひびが増える。 */
export default function BossArt({
  mood,
  className,
}: {
  mood: FreeRaidBossMood;
  className?: string;
}) {
  if (hasPictures) {
    return (
      <img
        src={pictures[LEVEL[mood] - 1]}
        width={800}
        height={600}
        className={className}
        alt={`ボスの${FREE_RAID_BOSS_NAME}`}
      />
    );
  }
  const level = Math.min(LEVEL[mood] - 1, 3);
  return (
    <svg viewBox="0 0 320 226" className={className} role="img" aria-label="ボスのマッスル鏡餅">
      <ellipse cx="160" cy="214" rx="104" ry="9" fill="#120e26" />
      <g
        transform={mood === 'down' ? 'rotate(-7 160 210)' : undefined}
        opacity={mood === 'down' ? 0.65 : 1}
      >
        <Arm />
        <g transform="translate(320 0) scale(-1 1)">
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
        <Face mood={mood} />
        <g fill="none" stroke="#7d745f" strokeWidth="3" strokeLinecap="round">
          {level >= 1 && <path d="M96 172l12 8l-6 11l11 7" />}
          {level >= 2 && <path d="M226 170l-13 8l7 10l-11 8M204 106l-9 6l4 9" />}
          {level >= 3 && <path d="M112 108l10 8l-6 9M150 178l9 9l-7 9M60 96l8 8l-5 8" />}
        </g>
      </g>
    </svg>
  );
}
