import { FREE_RAID_RECAST_FLOOR } from '../../lib/free-raid';
import styles from './RecastBar.module.css';

/** リキャストの戻り具合。枠の下端に重ね、満ちたら元どおり。 */
export default function RecastBar({ value }: { value: number }) {
  const ratio = (value - FREE_RAID_RECAST_FLOOR) / (1 - FREE_RAID_RECAST_FLOOR);
  return (
    <span className={styles.track} aria-hidden="true">
      <span
        className={styles.fill}
        style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%` }}
      />
    </span>
  );
}
