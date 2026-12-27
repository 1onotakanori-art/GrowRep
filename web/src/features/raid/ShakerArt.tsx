import { gachaPictures } from './gacha-pictures';
import styles from './GachaReveal.module.css';

/** プロテインのシェイカー。色はランクの光に合わせ、open はふたが開いたところ */
export default function ShakerArt({
  className,
  color = 'plain',
  open = false,
}: {
  className?: string;
  color?: 'plain' | 'gold' | 'rainbow';
  open?: boolean;
}) {
  const name = `gacha_shaker${color === 'plain' ? '' : `_${color}`}${open ? '_open' : ''}`;
  return (
    <span className={`${styles.shakerArt} ${className || ''}`}>
      <img src={gachaPictures[name]} alt="" />
    </span>
  );
}
