import { gachaPictures } from './gacha-pictures';
import styles from './GachaReveal.module.css';

/** SSR の直前: 鏡開きの木槌で、餅にひびが入る。hush は、割れる前に音が止まったような一瞬 */
export default function MalletScene({ hush }: { hush: boolean }) {
  return (
    <div className={`${styles.mochi} ${hush ? styles.hush : ''}`}>
      <svg viewBox="0 0 320 300" className={styles.mochiArt} aria-hidden="true">
        {/* 鏡餅（下の段、上の段） */}
        <ellipse cx="160" cy="284" rx="132" ry="10" fill="rgba(0,0,0,.35)" />
        {[
          ['M22 232c0-44 60-66 138-66s138 22 138 66-60 54-138 54S22 276 22 232z', 'M22 232c0 44 60 54 138 54s138-10 138-54c-8 26-62 36-138 36S30 258 22 232z'],
          ['M62 146c0-36 42-54 98-54s98 18 98 54-42 46-98 46-98-10-98-46z', 'M62 146c0 36 42 46 98 46s98-10 98-46c-8 22-46 30-98 30s-90-8-98-30z'],
        ].map(([shape, shade]) => (
          <g key={shape}>
            <path d={shape} fill="#fffdf6" />
            <path d={shade} fill="#e6dcc8" />
            <path d={shape} fill="none" stroke="#1d1b3a" strokeWidth="5" />
          </g>
        ))}
        {/* ひび。中から光がもれる */}
        <g className={styles.crack}>
          <path d="M178 93 164 120 184 140 160 166 180 190 154 214 172 238 156 284" />
          <path d="M164 120 134 130 114 120M184 140 224 150M160 166 122 178 94 172" />
          <path d="M154 214 106 226 82 246M172 238 224 236 252 252" />
        </g>
      </svg>
      <img src={gachaPictures.gacha_mallet} className={styles.mallet} alt="" />
    </div>
  );
}
