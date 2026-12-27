import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import {
  FREE_RAID_COIN_GIFT,
  FREE_RAID_LABEL,
  freeRaidDateKeys,
  isFreeRaidOpen,
  loginCoins,
} from '../../lib/free-raid';
import { formatDailyDateLabel, getDailyDateKeyJST } from '../../lib/daily-mission';
import CoinArt, { SpinningCoin } from './CoinArt';
import styles from './LoginBonus.module.css';

/**
 * レイドの期間中、その日最初に開いたときのログインボーナス。
 * コインは画面が出る前に受け取り済みなので、どう閉じても無くならない。
 * 書き込めなかったら何も出さず、次に開いたときにもう一度ためす。
 */
export default function LoginBonus({ hold }: { hold: boolean }) {
  const { isGuest } = useAuth();
  const { dailyMission, reloadDailyMission, claimRaidLogin } = useData();
  const state = dailyMission?.freeRaid || null;
  const [wonDay, setWonDay] = useState<string | null>(null);
  const tried = useRef<string | null>(null);

  const today = state?.dateKey;
  const preview = !!state?.preview;
  const claimable =
    !!state && !isGuest && !state.waiting && !state.coins.loginDone;
  useEffect(() => {
    if (!today || !claimable || tried.current === today) return;
    // 日付が変わったあとの古い画面で、前の日のぶんを受け取らないようにする
    const now = new Date();
    if (!preview && (!isFreeRaidOpen(now) || getDailyDateKeyJST(now) !== today)) return;
    tried.current = today;
    claimRaidLogin(today)
      .then((isNew) => {
        if (isNew) setWonDay(today);
      })
      .catch((e) => console.warn('[年末年始レイド] ログインボーナスに失敗:', e));
  }, [today, claimable, claimRaidLogin, preview]);

  // 前の日から開いたままの画面に戻ってきたときも、日付が変わっていれば読み直す
  useEffect(() => {
    if (!today || preview) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      if (getDailyDateKeyJST(new Date()) !== today) reloadDailyMission();
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [today, preview, reloadDailyMission]);

  const open = !!state && !!wonDay && !hold;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setWonDay(null);
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  if (!open || !state) return null;
  const keys = freeRaidDateKeys();
  return createPortal(
    <div className={styles.overlay} onClick={() => setWonDay(null)}>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label="ログインボーナス"
        onClick={(e) => e.stopPropagation()}
      >
        <p className={styles.sub}>
          {FREE_RAID_LABEL} {keys.indexOf(wonDay) + 1}日目
        </p>
        <h2 className={styles.title}>ログインボーナス</h2>
        <div className={styles.stage}>
          <span className={styles.rays} />
          <SpinningCoin className={styles.coin} />
        </div>
        {wonDay === FREE_RAID_COIN_GIFT.dateKey && (
          <p className={styles.gift}>ガチャ解禁記念 +{FREE_RAID_COIN_GIFT.coins}枚</p>
        )}
        <p className={styles.gain}>コイン +{loginCoins(wonDay)}枚</p>
        <p className={styles.total}>
          いま <strong>{state.coins.total}</strong>枚
        </p>
        <ul className={styles.stamps} aria-label="受け取った日">
          {keys.map((k) => {
            const got = state.coins.loginDays.includes(k);
            const [, m, d] = k.split('-').map(Number);
            return (
              <li
                key={k}
                className={`${got ? styles.got : ''} ${k === wonDay ? styles.now : ''}`}
                aria-label={`${formatDailyDateLabel(k)} ${got ? '受け取り済み' : ''}`}
              >
                <span className={styles.stamp}>
                  {got && <CoinArt className={styles.stampCoin} />}
                </span>
                {d === 1 ? `${m}/${d}` : d}
              </li>
            );
          })}
        </ul>
        <button type="button" className={styles.ok} autoFocus onClick={() => setWonDay(null)}>
          今日も鍛える
        </button>
      </div>
    </div>,
    document.body,
  );
}
