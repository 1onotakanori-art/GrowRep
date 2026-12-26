import styles from './CoinArt.module.css';

// coin/ に置いた絵（表は力こぶ、裏はダンベル）。無いあいだは下の仮の絵を描く
const files = import.meta.glob<string>('./coin/coin_evergreen*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
const FRONT = files['./coin/coin_evergreen.webp'];
const BACK = files['./coin/coin_evergreen_back.webp'] || FRONT;

/** コイン1枚（表）。 */
export default function CoinArt({ className }: { className?: string }) {
  return <Face src={FRONT} className={className} />;
}

/** 落ちてきて回り、そのあともときどき裏返るコイン。 */
export function SpinningCoin({ className }: { className?: string }) {
  return (
    <div className={`${styles.spinner} ${className || ''}`}>
      <div className={styles.coin}>
        <Face src={FRONT} className={styles.face} />
        <Face src={BACK} className={`${styles.face} ${styles.back}`} />
      </div>
    </div>
  );
}

function Face({ src, className }: { src?: string; className?: string }) {
  if (src) return <img src={src} alt="" className={className} draggable={false} />;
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
