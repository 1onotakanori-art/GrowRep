import { gachaPictures } from './gacha-pictures';
import styles from './GachaReveal.module.css';

/** プロテインのシェイカー。gold は SR・SSR 用の金色、open はふたが開いたところ */
export default function ShakerArt({
  className,
  gold = false,
  open = false,
}: {
  className?: string;
  gold?: boolean;
  open?: boolean;
}) {
  const name = `gacha_shaker${gold ? '_gold' : ''}${open ? '_open' : ''}`;
  return (
    <span className={`${styles.shakerArt} ${className || ''}`}>
      <img src={gachaPictures[name]} alt="" />
    </span>
  );
}
