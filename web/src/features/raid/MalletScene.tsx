import { gachaPictures } from './gacha-pictures';
import styles from './GachaReveal.module.css';

/** SSR の直前: 鏡開きの木槌で、餅にひびが入る。hush は、割れる前に音が止まったような一瞬 */
export default function MalletScene({ hush }: { hush: boolean }) {
  const mallet = gachaPictures.gacha_mallet;
  return (
    <div className={`${styles.mochi} ${hush ? styles.hush : ''}`}>
      <svg viewBox="0 0 320 300" className={styles.mochiArt} aria-hidden="true">
        {/* 鏡餅（下の段、上の段、みかん） */}
        <ellipse cx="160" cy="284" rx="132" ry="10" fill="rgba(0,0,0,.35)" />
        <path d="M22 232c0-44 60-66 138-66s138 22 138 66-60 54-138 54S22 276 22 232z" fill="#fffdf6" />
        <path d="M22 232c0 44 60 54 138 54s138-10 138-54c-8 26-62 36-138 36S30 258 22 232z" fill="#e6dcc8" />
        <path d="M62 146c0-36 42-54 98-54s98 18 98 54-42 46-98 46-98-10-98-46z" fill="#fffdf6" />
        <path d="M62 146c0 36 42 46 98 46s98-10 98-46c-8 22-46 30-98 30s-90-8-98-30z" fill="#e6dcc8" />
        <circle cx="160" cy="70" r="29" fill="#ff9f2e" />
        <path d="M160 44c10-14 24-12 30-6-8 8-18 10-30 6z" fill="#4c9a3f" />
        {/* ひび。中から光がもれる */}
        <g className={styles.crack}>
          <path d="M196 98 180 122 196 140 170 166 186 190 160 214 176 238 156 284" />
          <path d="M180 122 142 132 122 122M196 140 236 150M170 166 128 178 98 172" />
          <path d="M160 214 110 226 84 246M176 238 226 236 254 252" />
        </g>
      </svg>
      <div className={styles.mallet}>
        {mallet ? (
          <img src={mallet} alt="" />
        ) : (
          <svg viewBox="0 0 200 120" aria-hidden="true">
            <rect x="62" y="52" width="134" height="15" rx="7" fill="#c98d4b" />
            <rect x="8" y="22" width="62" height="76" rx="10" fill="#a8682f" />
            <path d="M8 32h62M8 88h62" stroke="#7c4719" strokeWidth="6" />
            <path d="M18 42v36M30 42v36" stroke="#c98d4b" strokeWidth="4" strokeLinecap="round" />
          </svg>
        )}
      </div>
    </div>
  );
}
