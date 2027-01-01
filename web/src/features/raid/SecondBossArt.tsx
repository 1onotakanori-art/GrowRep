import { useEffect } from 'react';
import { FREE_RAID_SECOND_NAME, type FreeRaidBossForm } from '../../lib/free-raid';
import type { BossPose } from './BossArt';

// boss/ に boss2_1 を置くと、下のコードで描いた仮の絵の代わりに使う
const files = import.meta.glob<string>('./boss/boss2_*.{png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const pictures: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url]),
);
const hasPictures = !!pictures.boss2_1;

/** 絵が欠けていても、近い絵で動く（本気の姿と攻撃は立ち姿、討伐は立ち姿を暗くして傾ける） */
function pictureOf(form: FreeRaidBossForm, pose: BossPose): string | undefined {
  if (form === 0) return pictures.boss2_defeated || pictures.boss2_1;
  if (pose !== 'stand') return pictures[`boss2_${pose}`] || pictures.boss2_1;
  return pictures[`boss2_${form}`] || pictures.boss2_1;
}

/** 攻撃・超回復の絵があるか。仮の絵は、どちらも描ける。 */
export const hasSecondPose = (pose: BossPose): boolean =>
  !hasPictures || pose === 'stand' || !!pictures[`boss2_${pose}`];
export const hasSecondDefeated = hasPictures && !!pictures.boss2_defeated;
/** 割れる演出で使う、倒した絵 */
export const secondDefeated = pictures.boss2_defeated
  ? { src: pictures.boss2_defeated, scale: 0.65 }
  : null;
/** 体だけを黒く塗った影の絵。後の形態の絵が届くまでの仮の姿にも使う */
export const bodyShadow = pictures.boss2_shadow;
/** 演出の前に読み込んでおく絵 */
export const secondIntroPictures = [pictures.boss2_1, pictures.boss2_shadow];

/**
 * 絵はどれも同じ高さに描かれていて、座る・ひざをつく絵は体が大きく写る。
 * 頭の大きさがそろうように縮めて出す（足元が基準）。
 */
const POSE_SCALE = { stand: 0.92, damage: 0.85, recovery: 0.71, defeated: 0.65 };
/** 足元は絵の下から3%の所。最初のボスと同じ5%の高さまで上げて、オーラが下の表示にかからないようにする */
const FEET = '50% 97%';
const LIFT = '0 -2%';

const INK = '#2b2433';
const MOCHI = '#fbf8f1';
const SHADE = '#e2dccf';
const line = {
  fill: 'none',
  stroke: INK,
  strokeWidth: 3,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

function Face({ form, pose }: { form: FreeRaidBossForm; pose: BossPose }) {
  if (form === 0 || pose === 'recovery') {
    return <path {...line} d="M184 128q6 5 12 0M206 128q6 5 12 0M194 143q7 5 14 0" />;
  }
  if (pose === 'damage') {
    return <path {...line} d="M184 123l10 4l-10 4M218 123l-10 4l10 4M194 145q7 -5 14 0" />;
  }
  return (
    <>
      <path d="M183 124l15 4q-6 6 -13 2ZM219 124l-15 4q6 6 13 2Z" fill={INK} />
      <path {...line} d={form === 2 ? 'M195 143h12' : 'M195 142q8 5 13 -2'} />
    </>
  );
}

/** 腕。ひじから先の向きだけを、姿ごとに変える */
const ARMS: Record<'stand' | 'guard' | 'fight', [string, string]> = {
  stand: ['M170 172Q154 190 156 214L160 230', 'M232 172Q250 188 254 204L278 194'],
  guard: ['M170 172Q158 192 178 200L214 176', 'M232 172Q244 192 224 200L188 176'],
  fight: ['M170 172Q150 184 152 204L172 188', 'M232 172Q254 180 262 196L252 168'],
};

/** 仮の絵。細く引き締まった餅の体に、墨色の袴。 */
function Placeholder({ form, pose, className }: ArtProps) {
  const [left, right] = ARMS[pose === 'damage' ? 'guard' : form === 2 ? 'fight' : 'stand'];
  const strong = form === 2;
  return (
    <svg
      viewBox="0 0 400 300"
      className={className}
      role="img"
      aria-label={`ボスの${FREE_RAID_SECOND_NAME}`}
    >
      <ellipse cx="201" cy="286" rx="52" ry="6" fill="#120e26" opacity="0.45" />
      {form !== 0 && (
        <g fill="none" stroke="#f5b921" strokeWidth={strong ? 4 : 2.5} strokeLinecap="round">
          <path d="M138 262Q126 220 140 176M264 262Q280 224 268 168M150 146Q148 128 158 112M250 146Q256 128 246 108" />
          {strong && <path d="M120 250Q108 214 120 182M284 250Q298 214 286 180M202 82V62M176 90L166 74M228 90L238 74" />}
        </g>
      )}
      {/* 鉢巻きの結び目 */}
      <path d="M224 118Q250 108 264 120Q250 122 240 130Q256 132 262 144Q242 140 224 124Z" fill="#d0342c" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      {/* 足 */}
      <path d="M176 258L174 280H160M226 258L228 280H242" {...line} strokeWidth="13" />
      <path d="M176 258L174 280H162M226 258L228 280H240" {...line} stroke={MOCHI} strokeWidth="8" />
      {/* 体 */}
      <path d="M190 154H212L236 168Q234 194 222 218H180Q168 194 166 168Z" fill={MOCHI} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M201 170V214M180 184Q190 192 201 186Q212 192 222 184M188 198H214M190 208H212" {...line} stroke={SHADE} />
      {strong && <path d="M178 172l8 8l-5 8M224 196l-8 5l4 8" {...line} stroke="#f5b921" strokeWidth="2.5" />}
      {/* 袴と、しめ縄の帯 */}
      <path d="M180 222H222L238 264H206L201 246L196 264H164Z" fill="#3a3448" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M178 220H224" {...line} strokeWidth="13" />
      <path d="M178 220H224" {...line} stroke="#cfa05a" strokeWidth="8" />
      <path d="M184 217l5 6M195 217l5 6M206 217l5 6M217 217l4 5" {...line} stroke="#8a6330" strokeWidth="2" />
      <path d="M190 226l7 4l-6 6l7 4l-5 7M212 226l-7 4l6 6l-7 4l5 7" {...line} stroke="#fff" strokeWidth="4" />
      {/* 腕 */}
      {[left, right].map((d) => (
        <g key={d}>
          <path d={d} {...line} strokeWidth="18" />
          <path d={d} {...line} stroke={MOCHI} strokeWidth="12.5" />
        </g>
      ))}
      {pose === 'recovery' && form !== 0 && (
        <g stroke={INK} strokeWidth="2.5">
          <rect x="268" y="166" width="17" height="26" rx="4" fill="#dcd6f5" />
          <rect x="266" y="160" width="21" height="8" rx="3" fill="#3a3448" />
        </g>
      )}
      {/* 頭 */}
      <circle cx="201" cy="128" r="27" fill="#f28c28" stroke={INK} strokeWidth="3" />
      <path d="M175 121Q201 106 227 121L225 111Q201 97 177 111Z" fill="#d0342c" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M201 101Q206 84 224 86Q220 102 201 101Z" fill="#5aa845" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <Face form={form} pose={pose} />
    </svg>
  );
}

/** 立ち姿の体だけを黒く塗った影。立ち姿に重ねると、オーラだけが光って見える。 */
export function SecondBossShadow({ className }: { className?: string }) {
  if (!pictures.boss2_shadow) return null;
  return (
    <img
      src={pictures.boss2_shadow}
      style={{ scale: String(POSE_SCALE.stand), transformOrigin: FEET, translate: LIFT }}
      className={className}
      alt=""
    />
  );
}

interface ArtProps {
  form: FreeRaidBossForm;
  pose: BossPose;
  className?: string;
}

/** 第二形態「真・鏡餅」。割れた鏡餅の中から出てくる、小さくて細いボス。 */
export default function SecondBossArt({ form, pose, className }: ArtProps) {
  // 攻撃や姿の切り替わりに間に合うよう、先に読み込んでおく
  useEffect(() => {
    Object.values(pictures).forEach((src) => {
      if (src) new Image().src = src;
    });
  }, []);
  if (!hasPictures) return <Placeholder form={form} pose={pose} className={className} />;
  return (
    <img
      src={pictureOf(form, pose)}
      style={{
        scale: String(POSE_SCALE[form === 0 && hasSecondDefeated ? 'defeated' : pose]),
        transformOrigin: FEET,
        translate: LIFT,
      }}
      width={800}
      height={600}
      className={className}
      alt={`ボスの${FREE_RAID_SECOND_NAME}`}
    />
  );
}
