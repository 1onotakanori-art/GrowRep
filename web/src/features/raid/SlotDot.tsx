import type { FreeRaidSlotId } from '../../lib/free-raid';
import styles from './SlotColor.module.css';

/** 種目の色の印。色だけに頼らないよう、必ず種目の名前と並べて使う。 */
export default function SlotDot({ id }: { id: FreeRaidSlotId }) {
  return <span className={`${styles.dot} ${styles[id]}`} aria-hidden="true" />;
}
