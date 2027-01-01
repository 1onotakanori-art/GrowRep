import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  FREE_RAID_SLOTS,
  bossName,
  formatPoints,
  laterBossOf,
  type FreeRaidRound,
  type FreeRaidSlotId,
  type FreeRaidState,
} from '../../lib/free-raid';
import {
  formatDailyCount,
  formatDailyDateLabel,
  getDailyBoundariesJST,
  getDailyDateKeyJST,
} from '../../lib/daily-mission';
import {
  buildRecap,
  cellTotal,
  recapBossAt,
  recapClock,
  recapCount,
  recapPeak,
  recapPlayAt,
  recapRows,
  recapTimeAt,
  recapValue,
  type Recap,
  type RecapPick,
  type RecapRow,
  type RecapUnit,
} from '../../lib/raid-recap';
import BossArt, { hasDefeatedPicture } from './BossArt';
import RecapDetail from './RecapDetail';
import SlotDot from './SlotDot';
import color from './SlotColor.module.css';
import styles from './RaidRecap.module.css';

const SPEEDS = [1, 2, 4];
const roundLabel = (round: FreeRaidRound) => laterBossOf(round)?.label ?? '第一形態';
const amount = (v: number, unit: RecapUnit) =>
  unit === 'pt' ? formatPoints(v) : formatDailyCount(v);
const UNIT: Record<RecapUnit, string> = { pt: 'pt', reps: '回' };
const percent = (v: number) => `${(v * 100).toFixed(2)}%`;

/** 再生の位置。動いている間は、画面の更新に合わせて進める。 */
function usePlayer(length: number) {
  const [still] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [play, setPlay] = useState(still ? length : 0);
  const [on, setOn] = useState(!still);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!on) return;
    let last: number | null = null;
    let id = 0;
    const tick = (now: number) => {
      // 別のアプリから戻ったときに、止まっていたぶんを一気に進めない
      const step = last === null ? 0 : Math.min(100, now - last) * speed;
      last = now;
      setPlay((p) => Math.min(length, p + step));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [on, speed, length]);
  useEffect(() => {
    if (play >= length) setOn(false);
  }, [play, length]);
  return { play, setPlay, on, setOn, speed, setSpeed, still };
}

/**
 * レイドの振り返り。再生すると日時が進み、人と日ごとの棒が種目の色で育って、順位が入れ替わる。
 * 止めて棒を押すと、その人のその日の記録を1回ずつ見られる。
 */
export default function RaidRecap({
  state,
  onClose,
}: {
  state: FreeRaidState;
  onClose: () => void;
}) {
  // 見ている途中で読み込み直されても、グラフを作り直さない
  const [recap] = useState(() => buildRecap(state));
  const player = usePlayer(recap.length);
  const { play, setPlay, on, setOn, speed, setSpeed } = player;
  const [unit, setUnit] = useState<RecapUnit>('pt');
  const [slot, setSlot] = useState<FreeRaidSlotId | null>(null);
  const [pick, setPick] = useState<RecapPick | null>(null);

  const ended = play >= recap.length;
  const at = recapTimeAt(recap, play);
  const count = recapCount(recap, at);
  const boss = recapBossAt(recap, at);
  const latest = recap.events[count - 1];
  const rows = useMemo(() => recapRows(recap, count, unit, slot), [recap, count, unit, slot]);
  const peak = useMemo(() => recapPeak(recap, unit, slot), [recap, unit, slot]);
  const dayAt = Math.min(recap.keys.length - 1, Math.max(0, recap.keys.indexOf(getDailyDateKeyJST(new Date(at)))));

  const toggle = useCallback(() => {
    if (ended) setPlay(0);
    setOn((v) => ended || !v);
  }, [ended, setPlay, setOn]);
  const open = useCallback(
    (next: RecapPick) => {
      setOn(false);
      setPick(next);
    },
    [setOn],
  );
  /** 前後の日の 0:00 へ。途中なら、まずその日の初めに戻る */
  const jump = (dir: -1 | 1) => {
    const start = (i: number) =>
      Math.max(recap.from, getDailyBoundariesJST(recap.keys[i]).start.getTime());
    const inside = at - start(dayAt) > 60 * 60 * 1000;
    const next = dir === 1 ? dayAt + 1 : inside ? dayAt : dayAt - 1;
    if (next >= recap.keys.length) setPlay(recap.length);
    else setPlay(recapPlayAt(recap, start(Math.max(0, next))));
  };

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pick) setPick(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pick, onClose]);

  const root = useRef<HTMLDivElement>(null);
  useFlyingHits(root, recap, count, on && !player.still, unit, slot);

  const total = rows.reduce((sum, r) => sum + r.total, 0);
  return createPortal(
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="レイドの振り返り">
      <div className={styles.sheet} ref={root}>
        <header className={styles.head}>
          <button type="button" className={styles.icon} onClick={onClose} aria-label="閉じる">
            <i className="fa-solid fa-xmark" />
          </button>
          <p className={styles.clock}>
            {formatDailyDateLabel(recap.keys[dayAt])}
            <span>{at >= recap.axis[1] ? '24:00' : recapClock(at)}</span>
          </p>
          <div className={styles.units} role="group" aria-label="棒の単位">
            {(['pt', 'reps'] as const).map((u) => (
              <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)}>
                {u === 'pt' ? '点' : '回数'}
              </button>
            ))}
          </div>
        </header>

        <section className={styles.boss}>
          <div className={styles.art} data-boss>
            <BossArt
              round={boss.round}
              form={boss.form}
              pose="stand"
              className={boss.form === 0 && !hasDefeatedPicture(boss.round) ? styles.down : ''}
            />
          </div>
          <div className={styles.bossText}>
            <p className={styles.bossName}>
              <span>
                <small>{roundLabel(boss.round)}</small> {bossName(boss.round)}
              </span>
              <span className={styles.hpText}>
                {formatPoints(Math.ceil(boss.hp))}
                <small>/{formatPoints(boss.goal)}pt</small>
              </span>
            </p>
            <span className={styles.hpBar}>
              <i style={{ width: percent(boss.hp / boss.goal) }} />
            </span>
            <p className={styles.news}>
              {boss.kill ? (
                <strong className={styles.kill}>
                  <i className="fa-solid fa-burst" /> {roundLabel(boss.round)}を討伐！ とどめ{' '}
                  {boss.kill.finisher}
                </strong>
              ) : ended ? (
                <span>
                  全員で <strong>{amount(total, unit)}</strong>
                  {UNIT[unit]}
                </span>
              ) : (
                latest && (
                  <>
                    <strong className={styles.newsName}>{latest.userName}</strong>
                    <span>
                      <SlotDot id={latest.slotId} /> {latest.label}
                    </span>
                    <strong>{formatDailyCount(latest.reps)}回</strong>
                    <span>{formatPoints(latest.points)}pt</span>
                  </>
                )
              )}
            </p>
          </div>
        </section>

        <div className={styles.slots} role="group" aria-label="種目でしぼる">
          {FREE_RAID_SLOTS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={slot === s.id}
              className={slot && slot !== s.id ? styles.slotOff : undefined}
              onClick={() => setSlot(slot === s.id ? null : s.id)}
            >
              <SlotDot id={s.id} />
              {s.command}
            </button>
          ))}
        </div>

        <div className={styles.board}>
          <div className={styles.days}>
            <span className={styles.scale}>
              棒の上端
              <b>
                {amount(peak, unit)}
                {UNIT[unit]}
              </b>
            </span>
            {recap.keys.map((k, i) => {
              const [, m, d] = k.split('-').map(Number);
              return (
                <button
                  key={k}
                  type="button"
                  className={i === dayAt ? styles.dayOn : undefined}
                  aria-label={`${formatDailyDateLabel(k)}のみんなの記録`}
                  onClick={() => open({ userId: null, day: i })}
                >
                  {i === 0 || d === 1 ? `${m}/${d}` : d}
                </button>
              );
            })}
          </div>
          <Grid rows={rows} keys={recap.keys} peak={peak} unit={unit} dayAt={dayAt} onOpen={open} />
          <Scrubber
            recap={recap}
            at={at}
            onMove={(t) => setPlay(recapPlayAt(recap, t))}
            onGrab={() => setOn(false)}
          />
        </div>

        <footer className={styles.controls}>
          <button
            type="button"
            className={styles.text}
            onClick={() => open({ userId: null, day: null })}
          >
            <i className="fa-solid fa-table-list" /> 一覧
          </button>
          <button type="button" className={styles.icon} onClick={() => jump(-1)} aria-label="前の日へ">
            <i className="fa-solid fa-backward-step" />
          </button>
          <button
            type="button"
            className={styles.play}
            onClick={toggle}
            aria-label={on ? '止める' : ended ? '最初から再生' : '再生'}
          >
            <i className={`fa-solid ${on ? 'fa-pause' : ended ? 'fa-rotate-left' : 'fa-play'}`} />
          </button>
          <button type="button" className={styles.icon} onClick={() => jump(1)} aria-label="次の日へ">
            <i className="fa-solid fa-forward-step" />
          </button>
          <button
            type="button"
            className={styles.text}
            onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}
            aria-label={`再生の速さ ${speed}倍`}
          >
            {speed}倍速
          </button>
        </footer>

        {pick && (
          <RecapDetail recap={recap} pick={pick} onPick={setPick} onClose={() => setPick(null)} />
        )}
      </div>
    </div>,
    document.body,
  );
}

/** 人ごとの行に、日ごとの棒を並べる。順位が変わると、行ごと上下に動く。 */
const Grid = memo(function Grid({
  rows,
  keys,
  peak,
  unit,
  dayAt,
  onOpen,
}: {
  rows: RecapRow[];
  keys: string[];
  peak: number;
  unit: RecapUnit;
  dayAt: number;
  onOpen: (pick: RecapPick) => void;
}) {
  return (
    <div className={styles.grid} style={{ '--n': rows.length } as CSSProperties}>
      {rows.map(({ member, total, order, days }) => (
        <div
          key={member.userId}
          className={`${styles.row} ${member.isMe ? styles.me : ''}`}
          style={{ '--i': order } as CSSProperties}
        >
          <button
            type="button"
            className={styles.who}
            onClick={() => onOpen({ userId: member.userId, day: null })}
          >
            <span className={styles.name}>
              <b>{total > 0 ? order + 1 : '—'}</b>
              <span>{member.userName}</span>
            </span>
            <span className={styles.total}>
              {amount(total, unit)}
              <small>{UNIT[unit]}</small>
            </span>
          </button>
          {days.map((cell, i) => {
            const sum = cellTotal(cell);
            return (
              <button
                key={keys[i]}
                type="button"
                data-cell={`${member.userId}:${i}`}
                className={`${styles.cell} ${i === dayAt ? styles.cellOn : ''}`}
                aria-label={`${member.userName} ${formatDailyDateLabel(keys[i])} ${amount(sum, unit)}${UNIT[unit]}`}
                onClick={() => onOpen({ userId: member.userId, day: i })}
              >
                <span className={styles.bar} style={{ height: percent(sum / peak) }}>
                  {FREE_RAID_SLOTS.filter((s) => cell[s.id] > 0).map((s) => (
                    <i key={s.id} className={color[s.id]} style={{ flexGrow: cell[s.id] }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
});

// 下の帯の図の大きさ（viewBox）。幅は日ごとの列とそろえて伸び縮みする
const W = 300;
const H = 40;

/** ボスの体力の推移を兼ねた、再生の位置のつまみ。なぞると前後に動かせる。 */
function Scrubber({
  recap,
  at,
  onMove,
  onGrab,
}: {
  recap: Recap;
  at: number;
  onMove: (at: number) => void;
  onGrab: () => void;
}) {
  const [left, right] = recap.axis;
  const ratio = (t: number) => (t - left) / (right - left);
  const shape = useMemo(() => {
    const top = Math.max(recap.goal, ...recap.kills.map((k) => k.goal));
    const points = recap.hpLog.map(
      (p) => `${(ratio(p.at) * W).toFixed(2)} ${(H - (p.hp / top) * (H - 3)).toFixed(2)}`,
    );
    const end = (ratio(recap.hpLog[recap.hpLog.length - 1].at) * W).toFixed(2);
    return `M${(ratio(recap.hpLog[0].at) * W).toFixed(2)} ${H}L${points.join('L')}L${end} ${H}Z`;
  }, [recap]);

  const track = useRef<HTMLDivElement>(null);
  const move = (e: PointerEvent) => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return;
    const p = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    onMove(Math.min(recap.to, Math.max(recap.from, left + p * (right - left))));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    onGrab();
    onMove(Math.min(recap.to, Math.max(recap.from, at + dir * 60 * 60 * 1000)));
  };
  return (
    <div className={styles.scrub}>
      <span className={styles.scale}>ボスの体力</span>
      <div
        ref={track}
        className={styles.track}
        role="slider"
        tabIndex={0}
        aria-label="再生の位置"
        aria-valuemin={recap.from}
        aria-valuemax={recap.to}
        aria-valuenow={Math.round(at)}
        aria-valuetext={`${formatDailyDateLabel(getDailyDateKeyJST(new Date(at)))} ${recapClock(at)}`}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          onGrab();
          move(e);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <path d={shape} className={styles.hpRest} />
          <path d={shape} className={styles.hpDone} style={{ clipPath: `inset(0 ${percent(1 - ratio(at))} 0 0)` }} />
        </svg>
        {recap.kills.map((k) => (
          <i
            key={k.round}
            className={`fa-solid fa-burst ${styles.killMark} ${k.at <= at ? styles.killOn : ''}`}
            style={{ left: percent(ratio(k.at)) }}
            aria-hidden="true"
          />
        ))}
        <span className={styles.needle} style={{ left: percent(ratio(at)) }} />
      </div>
    </div>
  );
}

/** 一度に飛ばす数の上限。速い再生で重くしない */
const FLY_LIMIT = 6;

/** 再生中、新しい攻撃を、その人のその日の棒からボスへ飛ばす。大きさは量に合わせる。 */
function useFlyingHits(
  root: { current: HTMLDivElement | null },
  recap: Recap,
  count: number,
  on: boolean,
  unit: RecapUnit,
  slot: FreeRaidSlotId | null,
) {
  const before = useRef(count);
  const big = useMemo(
    () => Math.max(1, ...recap.events.map((e) => recapValue(e, unit))),
    [recap, unit],
  );
  useLayoutEffect(() => {
    const from = before.current;
    before.current = count;
    const box = root.current;
    if (!on || !box || count <= from) return;
    const target = box.querySelector('[data-boss]');
    if (!target) return;
    const hits = recap.events
      .slice(from, count)
      .filter((e) => !slot || e.slotId === slot)
      .slice(-FLY_LIMIT);
    const base = box.getBoundingClientRect();
    const goal = target.getBoundingClientRect();
    hits.forEach((e) => {
      const cell = box.querySelector(`[data-cell="${CSS.escape(`${e.userId}:${e.day}`)}"]`);
      if (!cell) return;
      const c = cell.getBoundingClientRect();
      const size = 7 + 13 * Math.sqrt(recapValue(e, unit) / big);
      const ball = document.createElement('i');
      ball.className = `${styles.ball} ${color[e.slotId]}`;
      ball.style.width = ball.style.height = `${size}px`;
      box.appendChild(ball);
      const spot = (x: number, y: number, s: number) =>
        `translate(${x - base.left - size / 2}px, ${y - base.top - size / 2}px) scale(${s})`;
      const end = [goal.left + goal.width / 2, goal.top + goal.height * 0.55];
      const start = [c.left + c.width / 2, c.top + c.height / 2];
      const fly = ball.animate(
        [
          { transform: spot(start[0], start[1], 0.4), opacity: 1 },
          { transform: spot((start[0] + end[0]) / 2 + 24, (start[1] + end[1]) / 2, 1), opacity: 1 },
          { transform: spot(end[0], end[1], 0.7), opacity: 0.9 },
        ],
        { duration: 520, easing: 'ease-in' },
      );
      fly.onfinish = fly.oncancel = () => ball.remove();
    });
    if (hits.length) {
      target.animate(
        [{ translate: '0 0' }, { translate: '3px -2px' }, { translate: '-3px 0' }, { translate: '0 0' }],
        { duration: 180, delay: 500 },
      );
    }
  }, [count, on, recap, slot, unit, big, root]);
}
