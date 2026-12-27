import { useEffect, useRef, useState } from 'react';
import { useMode } from '../context/ModeContext';
import { AUTO_RELOAD_AWAY_MS, checkNewVersion } from '../lib/app-version';
import styles from './UpdateNotice.module.css';

/**
 * 新しい版が出たら、開いたままの古い画面を切り替える。
 * 確かめるのは、アプリに戻ったときと、ヘッダーの更新を押したとき。
 * 長く離れていたら自動で読み込み直し、そうでなければ、入力中の回数や
 * 動いているタイマーを消さないよう、知らせて押してもらう。
 */
export default function UpdateNotice() {
  const { refreshToken } = useMode();
  const [found, setFound] = useState(false);
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    const onChange = async () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        return;
      }
      const away = hiddenAt.current === null ? 0 : Date.now() - hiddenAt.current;
      hiddenAt.current = null;
      if (!(await checkNewVersion())) return;
      if (away >= AUTO_RELOAD_AWAY_MS) window.location.reload();
      else setFound(true);
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  const first = useRef(refreshToken);
  useEffect(() => {
    if (refreshToken === first.current) return;
    checkNewVersion().then((yes) => yes && setFound(true));
  }, [refreshToken]);

  if (!found) return null;
  return (
    <div className={styles.bar} role="status">
      <span>新しい版があります</span>
      <button type="button" className={styles.go} onClick={() => window.location.reload()}>
        切り替える
      </button>
      <button
        type="button"
        className={styles.close}
        aria-label="あとで"
        onClick={() => setFound(false)}
      >
        <i className="fa-solid fa-xmark" />
      </button>
    </div>
  );
}
