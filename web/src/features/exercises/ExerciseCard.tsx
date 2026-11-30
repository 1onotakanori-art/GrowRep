import { Barbadge, CreatorChip, StarRating } from '../../components/ui';
import { useData } from '../../context/DataContext';
import { sortTagsByCatalog } from '../../lib/tag-catalog';
import type { ExerciseRatingSummary, FreeExercise } from '../../lib/types';
import styles from './ExerciseCard.module.css';

export interface ExerciseCardStats {
  posts: number;
  /** 週間チャレンジに選ばれた回数 */
  weeklyCount: number;
  /** 次の週間チャレンジで選ばれる確率の表示。渡さなければ出さない */
  nextPick?: string;
}

/**
 * 種目カード。フリーの「種目」タブと週間の「チャレンジ」タブで同じ見た目にするための共通部品。
 * 評価・レビュー・お気に入りの処理は親が持つ（ここは表示とボタンだけ）。
 */
export default function ExerciseCard({
  exerciseKey,
  ex,
  number,
  summary,
  creatorName,
  inThisWeek = false,
  stats,
  favorite,
  onToggleFavorite,
  onEdit,
  rated,
  onRate,
  onReview,
  highlight = false,
}: {
  exerciseKey: string;
  ex: FreeExercise;
  /** 週間チャレンジの何種目目か（フリーでは渡さない） */
  number?: number;
  summary?: ExerciseRatingSummary;
  creatorName?: string | null;
  /** 「今週のチャレンジ」チップを出す */
  inThisWeek?: boolean;
  /** 投稿数など。null なら出さない（読み込み中・失敗） */
  stats?: ExerciseCardStats | null;
  favorite: boolean;
  /** 渡さなければお気に入りボタンを出さない（ゲストなど） */
  onToggleFavorite?: () => void;
  /** 渡すと編集ボタンを出す（自分が作った種目） */
  onEdit?: () => void;
  rated: boolean;
  onRate: () => void;
  onReview: () => void;
  highlight?: boolean;
}) {
  const { tagCatalog } = useData();
  const tags = sortTagsByCatalog(tagCatalog, ex.tags || []);
  return (
    <div
      id={`exercise-${exerciseKey}`}
      className={[
        styles.card,
        favorite && styles.cardFav,
        highlight && styles.cardFocus,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className={styles.cardHead}>
        {number != null && <span className={styles.num}>{number}</span>}
        <span className={styles.icon}>
          <i className={`fa-solid ${ex.icon || 'fa-dumbbell'}`} />
        </span>
        <div className={styles.titleWrap}>
          <span className={styles.name}>{ex.name}</span>
          <StarRating avg={summary?.avgRating} count={summary?.ratingCount || 0} />
        </div>
        {ex.barbarian && <Barbadge />}
        {onToggleFavorite && (
          <button
            className={favorite ? styles.favBtnOn : styles.favBtn}
            onClick={onToggleFavorite}
            aria-pressed={favorite}
            aria-label={favorite ? 'お気に入りから外す' : 'お気に入りに追加'}
            title={favorite ? 'お気に入りから外す' : 'お気に入りに追加'}
          >
            <i className={`fa-${favorite ? 'solid' : 'regular'} fa-bookmark`} />
          </button>
        )}
        {onEdit && (
          <button className={styles.editBtn} onClick={onEdit} aria-label="編集">
            <i className="fa-solid fa-pen" />
          </button>
        )}
      </div>
      {ex.rule && <p className={styles.rule}>{ex.rule}</p>}
      {(tags.length > 0 ||
        creatorName ||
        ex.excludeFromWeekly ||
        ex.excludeFromDaily ||
        inThisWeek) && (
        <div className={styles.cardTags}>
          {inThisWeek && (
            <span className={styles.weekChip}>
              <i className="fa-solid fa-bolt" /> 今週のチャレンジ
            </span>
          )}
          {tags.map((t) => (
            <span key={t} className="chip">
              {t}
            </span>
          ))}
          <CreatorChip name={creatorName} />
          {ex.excludeFromWeekly && (
            <span className={styles.exclChip}>
              <i className="fa-solid fa-calendar-xmark" /> 週間対象外
            </span>
          )}
          {ex.excludeFromDaily && (
            <span className={styles.exclChip}>
              <i className="fa-solid fa-bullseye" /> デイリー対象外
            </span>
          )}
        </div>
      )}
      {stats && (
        <div className={styles.stats}>
          <span title="投稿数">
            <i className="fa-solid fa-pen" /> 投稿 {stats.posts}
          </span>
          <span title="週間チャレンジに選ばれた回数">
            <i className="fa-solid fa-bolt" /> 週チャレ {stats.weeklyCount}回
          </span>
          {stats.nextPick != null && (
            <span title="次の週間チャレンジで選ばれる確率（推定）">
              <i className="fa-solid fa-dice" /> 次の選出 {stats.nextPick}
            </span>
          )}
        </div>
      )}
      <div className={styles.cardActions}>
        <button className={styles.rateBtn} onClick={onRate}>
          <i className="fa-solid fa-star" /> {rated ? '評価を変更' : '評価する'}
        </button>
        <button className={styles.reviewBtn} onClick={onReview}>
          <i className="fa-solid fa-comments" /> レビュー
        </button>
      </div>
    </div>
  );
}
