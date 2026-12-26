/**
 * コインの絵。絵が届いたら COIN_IMAGE に画像を入れるだけで、全部の場所が替わる。
 * それまでは、ダンベルを刻んだ仮のコインを描く。
 */
const COIN_IMAGE: string | null = null;

export default function CoinArt({ className }: { className?: string }) {
  if (COIN_IMAGE) return <img src={COIN_IMAGE} alt="" className={className} />;
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <circle cx="50" cy="52" r="46" fill="#b87a0a" />
      <circle cx="50" cy="49" r="46" fill="#f6bd2c" />
      <circle cx="50" cy="49" r="37" fill="#ffd45e" stroke="#d8951a" strokeWidth="2.5" />
      <g fill="#9a5d00">
        <rect x="34" y="45.5" width="32" height="7" rx="2" />
        <rect x="26" y="34" width="9" height="30" rx="3" />
        <rect x="65" y="34" width="9" height="30" rx="3" />
        <rect x="19.5" y="39.5" width="6" height="19" rx="2.5" />
        <rect x="74.5" y="39.5" width="6" height="19" rx="2.5" />
      </g>
      <path
        d="M22 30a34 34 0 0 1 20-15"
        fill="none"
        stroke="#fff3c4"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}
