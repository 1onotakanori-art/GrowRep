import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { FREE_RAID_LABEL, type FreeRaidState } from '../../lib/free-raid';
import { loadFreeRaidState } from '../../lib/free-raid-engine';
import RaidRecap from './RaidRecap';
import styles from './RecapEntry.module.css';

/**
 * 振り返りの入口。開催中は、画面がもう持っている状態をそのまま使う。
 * 終わった後（state が無いとき）だけ、押したときに結果を読む。
 */
export default function RecapEntry({ state }: { state: FreeRaidState | null }) {
  const { user } = useAuth();
  const { freeExercises, usersMap } = useData();
  const { toast } = useToast();
  const [shown, setShown] = useState<FreeRaidState | null>(null);
  const [busy, setBusy] = useState(false);

  async function open() {
    if (state) {
      setShown(state);
      return;
    }
    if (!user) return;
    setBusy(true);
    try {
      const s = await loadFreeRaidState(user.uid, freeExercises, usersMap, new Date(), true);
      if (s) setShown(s);
    } catch (e) {
      console.error('[年末年始レイド] 振り返りの読み込みに失敗:', e);
      toast('読み込めませんでした。少し後でもう一度お試しください', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={styles.entry} onClick={open} disabled={busy}>
        <i className={`fa-solid ${busy ? 'fa-spinner fa-spin' : 'fa-circle-play'}`} />
        <strong>{FREE_RAID_LABEL}の振り返り</strong>
        <i className="fa-solid fa-chevron-right" />
      </button>
      {shown && <RaidRecap state={shown} onClose={() => setShown(null)} />}
    </>
  );
}
