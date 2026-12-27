import { gachaPictures } from './gacha-pictures';

/** プロテインのシェイカー。ガチャの絵（色はテーマによらず同じ）。gold は SR・SSR 用の金色 */
export default function ShakerArt({
  className,
  gold = false,
  open = false,
}: {
  className?: string;
  gold?: boolean;
  /** ふたが開いたところ */
  open?: boolean;
}) {
  const picture = gachaPictures[`gacha_shaker${gold ? '_gold' : ''}${open ? '_open' : ''}`];
  if (picture) {
    // 絵のまわりの余白のぶん大きく出して、仮の絵と同じ大きさに見せる
    return (
      <span className={className} style={{ display: 'block', aspectRatio: '100 / 130' }}>
        <img
          src={picture}
          alt=""
          style={{ width: '100%', height: '100%', objectFit: 'contain', transform: 'scale(1.2)' }}
        />
      </span>
    );
  }
  const [lid, lidDark, body, drink, mark] = gold
    ? ['#fcc419', '#e08e0b', '#fff3bf', '#f5a623', '#b35c00']
    : ['#f76707', '#d9480f', '#e7e5f5', '#c99a6b', '#6c5ce7'];
  return (
    <svg viewBox="0 0 100 130" className={className} aria-hidden="true" overflow="visible">
      {/* ふた。開いたときは、上に飛ぶ */}
      <g transform={open ? 'translate(16 -34) rotate(24 50 20)' : undefined}>
        <rect x="40" y="4" width="22" height="13" rx="4" fill={lidDark} />
        <path d="M24 17h52a5 5 0 0 1 5 5v13H19V22a5 5 0 0 1 5-5z" fill={lid} />
        <path d="M19 28h62v7H19z" fill={lidDark} />
      </g>
      {/* 容器と中身 */}
      <path d="M22 35h56l-6 84a7 7 0 0 1-7 6H35a7 7 0 0 1-7-6z" fill={body} />
      <path d="M24.6 71c8-6 15 5 25 0s17-5 25.8 0L72 119a7 7 0 0 1-7 6H35a7 7 0 0 1-7-6z" fill={drink} />
      <circle cx="40" cy="60" r="3" fill={drink} />
      <circle cx="60" cy="54" r="2" fill={drink} />
      {/* 目盛り */}
      <g stroke={mark} strokeWidth="2.4" strokeLinecap="round">
        <path d="M66 50h7M66 62h6M65 86h6M65 98h5" />
      </g>
      {/* ダンベルの印 */}
      <g fill="#fff">
        <rect x="40" y="93" width="18" height="5" rx="1.5" />
        <rect x="35" y="86" width="6" height="19" rx="2" />
        <rect x="57" y="86" width="6" height="19" rx="2" />
      </g>
      <path d="M30 43l3 62" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}
