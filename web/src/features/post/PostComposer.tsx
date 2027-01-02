import { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useMode } from '../../context/ModeContext';
import { useToast } from '../../context/ToastContext';
import { submitContinuousSet, submitPost } from '../../lib/posts';
import { continuousKeysOf } from '../../lib/continuous-set';
import {
  getModeExercises,
  isWeeklyPostLockedByDailyMission,
} from '../../lib/mode-exercises';
import {
  EMPTY_EXERCISE_FILTER,
  collectExerciseTags,
  filterExercises,
  type ExerciseFilter,
} from '../../lib/exercise-filter';
import { EmptyState, ExerciseIcon, Barbadge } from '../../components/ui';
import ExerciseSearchBar from '../../components/ExerciseSearchBar';
import ExerciseTagsRow from '../../components/ExerciseTagsRow';
import { WEEKLY_PAUSE_NOTE, WEEKLY_PAUSE_RESUME_NOTE } from '../../lib/raid-mode';
import { favoritesFirst } from '../../lib/favorites';
import { exerciseCreatorName } from '../../lib/exercise-creator';
import { useFavorites } from '../../hooks/useFavorites';
import type { NavKey } from '../../shell/BottomNav';
import ContinuousSetForm, { type SetEntry } from './ContinuousSetForm';
import styles from './PostComposer.module.css';

export default function PostComposer({
  onNavigate,
}: {
  onNavigate?: (k: NavKey) => void;
}) {
  const { user } = useAuth();
  const { mode, refresh } = useMode();
  const { freeExercises, weeklyChallenge, dailyMission, usersMap } = useData();
  const { toast } = useToast();
  const [selected, setSelected] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<ExerciseFilter>(EMPTY_EXERCISE_FILTER);
  const { favorites } = useFavorites();

  const exercises = useMemo(
    () =>
      getModeExercises(
        mode,
        freeExercises,
        weeklyChallenge,
        new Date(),
        dailyMission,
      ),
    [mode, freeExercises, weeklyChallenge, dailyMission],
  );

  // フリーモードは種目数が多いので検索・タグで絞り込めるようにする（週間は数種目なので不要）
  const searchable = mode === 'free';
  const tags = useMemo(
    () => (searchable ? collectExerciseTags(exercises.map((e) => e.ex)) : []),
    [searchable, exercises],
  );
  // フリーはお気に入りを先頭に（週間は種目が決まっているので並びを変えない）
  const visible = useMemo(
    () =>
      searchable
        ? favoritesFirst(
            filterExercises(exercises, (e) => e.ex, filter),
            (e) => e.key,
            favorites,
          )
        : exercises,
    [searchable, exercises, filter, favorites],
  );

  // 週間チャレンジは、その日のデイリーミッションをクリアするまで投稿できない
  const dailyLocked =
    mode === 'weekly' && isWeeklyPostLockedByDailyMission(dailyMission);

  // 「連続種目」が2つ以上ある週は、その種目だけ1周分をまとめて入力する
  const continuousKeys = useMemo(
    () =>
      mode === 'weekly' && !dailyLocked
        ? continuousKeysOf(
            exercises.filter((e) => !e.locked).map((e) => e.key),
            freeExercises,
            weeklyChallenge?.weekStart,
          )
        : [],
    [mode, dailyLocked, exercises, freeExercises, weeklyChallenge],
  );

  async function handleSubmitSet(entries: SetEntry[]): Promise<boolean> {
    if (!user) return false;
    if (dailyLocked) {
      toast('今日のデイリーミッションをクリアすると投稿できます', 'error');
      return false;
    }
    setBusy(true);
    try {
      await submitContinuousSet(user, entries, continuousKeys.length);
      toast('1セットを投稿しました！', 'success');
      refresh();
      return true;
    } catch {
      toast('投稿に失敗しました', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(key: string) {
    if (!user) return;
    // 画面を開いたまま日付をまたいだ場合に備え、送信時にもロックを確認する
    if (dailyLocked) {
      toast('今日のデイリーミッションをクリアすると投稿できます', 'error');
      setSelected(null);
      return;
    }
    const num = parseInt(value, 10);
    if (!num || num <= 0 || isNaN(num) || num > 10000) {
      toast('回数または秒数を正しく入力してください（1〜10000）', 'error');
      return;
    }
    setBusy(true);
    try {
      await submitPost(user, key, num);
      toast('投稿しました！', 'success');
      setSelected(null);
      setValue('');
      refresh();
    } catch {
      toast('投稿に失敗しました', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (mode === 'weekly' && weeklyChallenge?.paused) {
    return (
      <EmptyState
        icon="fa-umbrella-beach"
        message={`${WEEKLY_PAUSE_NOTE}${WEEKLY_PAUSE_RESUME_NOTE}`}
      />
    );
  }
  if (mode === 'weekly' && exercises.length === 0) {
    return (
      <EmptyState
        icon="fa-hourglass-half"
        message="今週のチャレンジ種目を準備中です"
      />
    );
  }
  if (mode === 'free' && exercises.length === 0) {
    return (
      <EmptyState
        icon="fa-dumbbell"
        message="種目がまだありません。「種目」タブから追加できます"
      />
    );
  }

  return (
    <div className={styles.grid}>
      {searchable && (
        <ExerciseSearchBar
          value={filter}
          onChange={setFilter}
          tags={tags}
          resultCount={visible.length}
          className={styles.search}
        />
      )}
      {searchable && visible.length === 0 && (
        <EmptyState
          icon="fa-magnifying-glass"
          message="該当する種目がありません"
        />
      )}
      {dailyLocked && (
        <div className={styles.dailyLockNotice}>
          <p>
            <i className="fa-solid fa-lock" /> 今日のデイリーミッションを
            クリアすると、今週のチャレンジ種目に投稿できます。
          </p>
          {onNavigate && (
            <button
              className={styles.dailyLockJump}
              onClick={() => onNavigate('daily')}
            >
              <i className="fa-solid fa-bullseye" /> デイリーミッションへ
            </button>
          )}
        </div>
      )}
      {continuousKeys.length > 0 && (
        <ContinuousSetForm
          keys={continuousKeys}
          freeExercises={freeExercises}
          busy={busy}
          onSubmit={handleSubmitSet}
        />
      )}
      {visible.map(({ key, ex, locked, lockReason }) => {
        if (continuousKeys.includes(key)) return null;
        if (locked && lockReason === 'daily') {
          return (
            <div
              key={key}
              className={`${styles.locked} ${styles.dailyLocked}`}
              onClick={() => onNavigate?.('daily')}
            >
              <span className={styles.lockIcon}>
                <i className="fa-solid fa-lock" />
              </span>
              <span className={styles.lockName}>{ex.name}</span>
              <span className={styles.lockNote}>
                デイリーミッションをクリアすると解禁
              </span>
            </div>
          );
        }
        if (locked) {
          return (
            <div key={key} className={styles.locked}>
              <span className={styles.lockIcon}>
                <i className="fa-solid fa-lock" />
              </span>
              <span className={styles.lockName}>？？？</span>
              <span className={styles.lockNote}>水曜13:00 解禁</span>
            </div>
          );
        }
        const open = selected === key;
        const fav = searchable && favorites.has(key);
        return (
          <div
            key={key}
            className={`${styles.card} ${open ? styles.cardOpen : ''}`}
          >
            <button
              className={styles.cardHead}
              onClick={() => {
                setSelected(open ? null : key);
                setValue('');
              }}
            >
              <span className={styles.icon}>
                <ExerciseIcon icon={ex.icon} />
              </span>
              <span className={styles.name}>
                {ex.name}
                {fav && (
                  <i
                    className={`fa-solid fa-bookmark ${styles.favMark}`}
                    title="お気に入り"
                    aria-label="お気に入り"
                  />
                )}
              </span>
              {ex.barbarian && <Barbadge />}
              <i
                className={`fa-solid fa-chevron-${open ? 'up' : 'down'} ${styles.chev}`}
              />
            </button>
            {ex.rule && !open && <p className={styles.rule}>{ex.rule}</p>}
            <ExerciseTagsRow
              exerciseKey={key}
              tags={ex.tags || []}
              creatorName={exerciseCreatorName(ex, usersMap)}
              className={styles.tagsRow}
            />
            {open && (
              <div className={styles.form}>
                {ex.rule && <p className={styles.ruleOpen}>{ex.rule}</p>}
                <div className={styles.inputRow}>
                  <input
                    className="field"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={10000}
                    placeholder={ex.barbarian ? '秒数' : '回数'}
                    value={value}
                    autoFocus
                    onChange={(e) => setValue(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSubmit(key)}
                  />
                  <span className={styles.unit}>
                    {ex.barbarian ? '秒' : '回'}
                  </span>
                  <button
                    className="btn-primary"
                    disabled={busy}
                    onClick={() => handleSubmit(key)}
                  >
                    {busy ? (
                      <i className="fa-solid fa-circle-notch spin" />
                    ) : (
                      '投稿'
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
