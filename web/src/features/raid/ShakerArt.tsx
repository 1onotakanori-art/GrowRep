/** プロテインのシェイカー。ガチャの絵（色はテーマによらず同じ） */
export default function ShakerArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 130" className={className} aria-hidden="true">
      {/* ふた */}
      <rect x="40" y="4" width="22" height="13" rx="4" fill="#d9480f" />
      <path d="M24 17h52a5 5 0 0 1 5 5v13H19V22a5 5 0 0 1 5-5z" fill="#f76707" />
      <path d="M19 28h62v7H19z" fill="#d9480f" />
      {/* 容器と中身 */}
      <path d="M22 35h56l-6 84a7 7 0 0 1-7 6H35a7 7 0 0 1-7-6z" fill="#e7e5f5" />
      <path d="M24.6 71c8-6 15 5 25 0s17-5 25.8 0L72 119a7 7 0 0 1-7 6H35a7 7 0 0 1-7-6z" fill="#c99a6b" />
      <circle cx="40" cy="60" r="3" fill="#c99a6b" />
      <circle cx="60" cy="54" r="2" fill="#c99a6b" />
      {/* 目盛り */}
      <g stroke="#6c5ce7" strokeWidth="2.4" strokeLinecap="round">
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
