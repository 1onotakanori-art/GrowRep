import type { Mode } from '../lib/types';
import styles from './BottomNav.module.css';

export type NavKey =
  | 'home'
  | 'daily'
  | 'timer'
  | 'post'
  | 'ranking'
  | 'center'
  /** 交換（年末年始レイドの間、レイドモードだけに出る） */
  | 'exchange'
  /** ステータス（同上） */
  | 'status'
  | 'mypage'
  /** ボトムナビには出さないサブページ（ホームのバナー／マイページから開く） */
  | 'report'
  /** 年間の振り返り（ホームのリンクから開くサブページ） */
  | 'year'
  /** 種目一覧のサブページ（フリー以外のモードで「種目詳細」を押したとき） */
  | 'exercise';

interface Item {
  key: NavKey;
  label: string;
  icon: string;
}

const BASE: Item[] = [
  { key: 'home', label: 'ホーム', icon: 'fa-house' },
  { key: 'daily', label: 'デイリー', icon: 'fa-bullseye' },
  { key: 'timer', label: 'タイマー', icon: 'fa-stopwatch' },
  { key: 'post', label: '投稿', icon: 'fa-pen-to-square' },
  { key: 'ranking', label: 'ランキング', icon: 'fa-ranking-star' },
];

/** 年末年始レイドの間の、レイドモードのタブ */
const RAID_ITEMS: Item[] = [
  { key: 'home', label: 'ホーム', icon: 'fa-house' },
  { key: 'daily', label: 'レイド', icon: 'fa-dragon' },
  { key: 'status', label: 'ステータス', icon: 'fa-chart-line' },
  { key: 'center', label: '記録', icon: 'fa-scroll' },
  { key: 'exchange', label: '交換', icon: 'fa-gift' },
  { key: 'mypage', label: 'マイページ', icon: 'fa-user' },
];

export default function BottomNav({
  active,
  onChange,
  mode,
  raidOn = false,
  dailyPending = false,
}: {
  active: NavKey;
  onChange: (k: NavKey) => void;
  mode: Mode;
  /** 年末年始レイドの開催中（開始前の案内を含む）か */
  raidOn?: boolean;
  /** 今日のデイリーミッションが未クリアなら赤ドットを出す。 */
  dailyPending?: boolean;
}) {
  const center: Item =
    mode === 'weekly'
      ? { key: 'center', label: 'チャレンジ', icon: 'fa-trophy' }
      : mode === 'raid'
        ? { key: 'center', label: '得点', icon: 'fa-ranking-star' }
        : mode === 'dropset'
          ? { key: 'center', label: '種目', icon: 'fa-weight-hanging' }
          : { key: 'center', label: '種目', icon: 'fa-dumbbell' };

  const items: Item[] =
    mode === 'raid' && raidOn
      ? RAID_ITEMS
      : [
          ...BASE,
          center,
          { key: 'mypage', label: 'マイページ', icon: 'fa-user' },
        ];

  return (
    <nav
      className={styles.nav}
      style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}
    >
      {items.map((it) => {
        const on = active === it.key;
        return (
          <button
            key={it.key}
            className={on ? styles.itemOn : styles.item}
            onClick={() => onChange(it.key)}
            aria-current={on ? 'page' : undefined}
          >
            <span className={styles.iconWrap}>
              <i className={`fa-solid ${it.icon}`} />
              {it.key === 'daily' && dailyPending && (
                <span className={styles.dot} />
              )}
            </span>
            <span>{it.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
