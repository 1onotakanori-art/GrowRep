import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import { useMode } from './ModeContext';
import { useAuth } from './AuthContext';
import { loadFreeExercises } from '../lib/exercises';
import { claimFreeRaidLogin, getUsersMap } from '../lib/users';
import { loadTagCatalog, saveTagAdditions } from '../lib/tag-catalog-engine';
import {
  DEFAULT_TAG_CATALOG,
  type TagAddition,
  type TagCatalog,
} from '../lib/tag-catalog';
import {
  getOrUpdateWeeklyChallenge,
  getWeeklyConfig,
  checkAndFinalizePassedWeeks,
} from '../lib/weekly-engine';
import { loadDailyMissionState } from '../lib/daily-mission-engine';
import { freeRaidStartAt, type FreeRaidSlotId } from '../lib/free-raid';
import { pullRaidGacha, setRaidTitle, spendRaidItem } from '../lib/raid-items-engine';
import type { RaidItemId, RaidPrize } from '../lib/raid-items';
import type { DailyMissionState } from '../lib/daily-mission';
import type {
  FreeExerciseMap,
  UserData,
  WeeklyChallenge,
  WeeklyConfig,
} from '../lib/types';

export interface DataCtx {
  freeExercises: FreeExerciseMap;
  setFreeExercises: (m: FreeExerciseMap) => void;
  usersMap: Record<string, UserData>;
  weeklyChallenge: WeeklyChallenge | null;
  weeklyConfig: WeeklyConfig | null;
  loading: boolean;
  reloadExercises: () => Promise<void>;
  /** 今日のデイリーミッション（モード非依存の共通機能）。 */
  dailyMission: DailyMissionState | null;
  dailyLoading: boolean;
  reloadDailyMission: () => Promise<void>;
  /** 年末年始レイドのログインボーナスを受け取る。今日ぶんを新しく受け取れたら true */
  claimRaidLogin: (dateKey: string) => Promise<boolean>;
  /** レイドのガチャとアイテム。どれも記録してから、レイドの状態を読み直す */
  raidItems: {
    pull: () => Promise<RaidPrize>;
    spend: (item: RaidItemId, slot: FreeRaidSlotId | null) => Promise<void>;
    setTitle: (title: string | null) => Promise<void>;
  };
  /** タグの属性（部位・負荷…）。settings_free/tag_catalog */
  tagCatalog: TagCatalog;
  /** 新しいタグを属性に登録する（全員に反映） */
  addTagsToCatalog: (additions: TagAddition[]) => Promise<void>;
}

const Ctx = createContext<DataCtx | null>(null);
export { Ctx as DataContext };

export function DataProvider({ children }: { children: ReactNode }) {
  const { mode, refreshToken } = useMode();
  const { user } = useAuth();
  const [freeExercises, setFreeExercises] = useState<FreeExerciseMap>({});
  const [usersMap, setUsersMap] = useState<Record<string, UserData>>({});
  const [weeklyChallenge, setWeeklyChallenge] =
    useState<WeeklyChallenge | null>(null);
  const [weeklyConfig, setWeeklyConfig] = useState<WeeklyConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [dailyMission, setDailyMission] = useState<DailyMissionState | null>(
    null,
  );
  const [dailyLoading, setDailyLoading] = useState(true);
  const [tagCatalog, setTagCatalog] = useState<TagCatalog>(DEFAULT_TAG_CATALOG);

  const addTagsToCatalog = useCallback(async (additions: TagAddition[]) => {
    if (additions.length === 0) return;
    setTagCatalog(await saveTagAdditions(additions));
  }, []);

  const reloadExercises = useCallback(async () => {
    const map = await loadFreeExercises();
    setFreeExercises(map);
  }, []);

  const reloadDailyMission = useCallback(async () => {
    if (!user) return;
    const map = Object.keys(freeExercises).length
      ? freeExercises
      : await loadFreeExercises();
    try {
      setDailyMission(await loadDailyMissionState(user.uid, map, usersMap));
    } catch (e) {
      console.error('[DataProvider] デイリーミッション取得失敗:', e);
    }
  }, [user, freeExercises, usersMap]);

  // 書き込めたら、手元のユーザー情報にも今日ぶんを足して、コインの枚数を合わせる
  const claimRaidLogin = useCallback(
    async (dateKey: string) => {
      if (!user) return false;
      const isNew = await claimFreeRaidLogin(user.uid, dateKey);
      const mine = usersMap[user.uid] || {};
      const next = {
        ...usersMap,
        [user.uid]: {
          ...mine,
          freeRaidLogins: [...new Set([...(mine.freeRaidLogins || []), dateKey])],
        },
      };
      setUsersMap(next);
      try {
        setDailyMission(await loadDailyMissionState(user.uid, freeExercises, next));
      } catch (e) {
        // 受け取りは済んでいるので、枚数の表示が遅れるだけ
        console.warn('[DataProvider] コインの枚数を読み直せませんでした:', e);
      }
      return isNew;
    },
    [user, usersMap, freeExercises],
  );

  // 失敗したときも読み直す（別の端末で先に引いていた場合などに、画面を合わせるため）
  const raid = dailyMission?.freeRaid;
  const raidItems = useMemo(() => {
    const write = async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } finally {
        await reloadDailyMission();
      }
    };
    const ready = () => {
      if (!user || !raid) throw new Error('raid not ready');
      return { uid: user.uid, raid };
    };
    return {
      pull: () =>
        write(async () => {
          const { uid, raid: r } = ready();
          return pullRaidGacha(uid, r.myItems.nextPull, r.coins.earned);
        }),
      spend: (item: RaidItemId, slot: FreeRaidSlotId | null) =>
        write(async () => {
          const { uid, raid: r } = ready();
          return spendRaidItem(uid, r.myItems.nextUse, item, slot);
        }),
      setTitle: (title: string | null) =>
        write(async () => setRaidTitle(ready().uid, title)),
    };
  }, [user, raid, reloadDailyMission]);

  // 年末年始レイドは朝7:00に始まる。開いたままの画面でも、その時刻に切り替える。
  // スマホは裏に回るとタイマーが止まるので、画面に戻ってきたときにも確かめる
  useEffect(() => {
    const startAt = freeRaidStartAt().getTime();
    if (!user || Date.now() >= startAt) return;
    let done = false;
    const check = () => {
      if (done || Date.now() < startAt) return;
      done = true;
      reloadDailyMission();
    };
    const id = window.setTimeout(check, startAt - Date.now() + 500);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [user, reloadDailyMission]);

  // デイリーはモードによらず同じ。モードを替えただけなら、出ている画面を残したまま裏で取り直す
  const dailyLoadedFor = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadKey = `${user?.uid}_${refreshToken}`;
    (async () => {
      setLoading(true);
      if (dailyLoadedFor.current !== loadKey) setDailyLoading(true);
      try {
        const forceUsers = refreshToken > 0;
        const [exMap, uMap, catalog] = await Promise.all([
          loadFreeExercises(),
          getUsersMap(forceUsers),
          // 読めなくても種目は使えるので、初期値のまま進める
          loadTagCatalog().catch((e) => {
            console.error('[DataProvider] タグ属性の取得失敗:', e);
            return null;
          }),
        ]);
        if (cancelled) return;
        setFreeExercises(exMap);
        setUsersMap(uMap);
        if (catalog) setTagCatalog(catalog);

        // デイリーミッションはモード非依存。週間の重い処理より先に解決して、
        // 未クリア時の初期タブ切り替えを待たせない。
        if (user) {
          try {
            const daily = await loadDailyMissionState(user.uid, exMap, uMap);
            if (cancelled) return;
            setDailyMission(daily);
            dailyLoadedFor.current = loadKey;
          } catch (e) {
            console.error('[DataProvider] デイリーミッション取得失敗:', e);
          }
        }
        if (!cancelled) setDailyLoading(false);

        if (mode === 'weekly') {
          const cfg = await getWeeklyConfig();
          const challenge = await getOrUpdateWeeklyChallenge(exMap);
          if (cancelled) return;
          setWeeklyConfig(cfg);
          setWeeklyChallenge(challenge);
          // 過去週の詳細バックフィル（非同期・失敗しても無視）
          checkAndFinalizePassedWeeks(exMap).catch(() => {});
        } else {
          setWeeklyChallenge(null);
        }
      } catch (e) {
        console.error('[DataProvider] 初期ロード失敗:', e);
      } finally {
        if (!cancelled) {
          setLoading(false);
          setDailyLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, refreshToken, user]);

  return (
    <Ctx.Provider
      value={{
        freeExercises,
        setFreeExercises,
        usersMap,
        weeklyChallenge,
        weeklyConfig,
        loading,
        reloadExercises,
        dailyMission,
        dailyLoading,
        reloadDailyMission,
        claimRaidLogin,
        raidItems,
        tagCatalog,
        addTagsToCatalog,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useData(): DataCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}
