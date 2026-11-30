import { useData } from '../context/DataContext';
import { useOpenExercise } from '../shell/ExerciseNav';
import { sortTagsByCatalog } from '../lib/tag-catalog';
import { CreatorChip } from './ui';
import styles from './ExerciseTagsRow.module.css';

/**
 * 種目のタグ（属性順）・作成者と「種目詳細」ボタンの行。投稿（フリー・週間）・デイリーで使う。
 * 詳細ボタンは種目タブの該当カードへ移動する（shell/ExerciseNav）。
 */
export default function ExerciseTagsRow({
  exerciseKey,
  tags,
  creatorName,
  className,
}: {
  exerciseKey: string;
  tags: string[];
  /** 渡すと作成者を出す（lib/exercise-creator の exerciseCreatorName） */
  creatorName?: string | null;
  className?: string;
}) {
  const { tagCatalog } = useData();
  const openExercise = useOpenExercise();
  const sorted = sortTagsByCatalog(tagCatalog, tags);
  if (sorted.length === 0 && !creatorName && !openExercise) return null;
  return (
    <div className={className ? `${styles.row} ${className}` : styles.row}>
      <div className={styles.tags}>
        {sorted.map((t) => (
          <span key={t} className="chip">
            {t}
          </span>
        ))}
        <CreatorChip name={creatorName} />
      </div>
      {openExercise && (
        <button
          type="button"
          className={styles.detailBtn}
          onClick={() => openExercise(exerciseKey)}
        >
          種目詳細 <i className="fa-solid fa-chevron-right" />
        </button>
      )}
    </div>
  );
}
