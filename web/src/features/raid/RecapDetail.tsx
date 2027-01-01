import { useState } from 'react';
import { FREE_RAID_SLOTS, formatPoints } from '../../lib/free-raid';
import { formatDailyCount, formatDailyDateLabel, getDailyBoundariesJST } from '../../lib/daily-mission';
import {
  cellTotal,
  recapClock,
  recapPicked,
  recapSums,
  type Recap,
  type RecapEvent,
  type RecapPick,
} from '../../lib/raid-recap';
import SlotDot from './SlotDot';
import color from './SlotColor.module.css';
import styles from './RecapDetail.module.css';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 人と日を選んで、数字で細かく見る。1日なら何時に何をしたか、全期間なら日ごとの表。 */
export default function RecapDetail({
  recap,
  pick,
  onPick,
  onClose,
}: {
  recap: Recap;
  pick: RecapPick;
  onPick: (pick: RecapPick) => void;
  onClose: () => void;
}) {
  const { userId, day } = pick;
  const events = recapPicked(recap, pick);
  const sums = recapSums(events);
  return (
    <div className={styles.back} onClick={onClose}>
      <div className={styles.sheet} onClick={(e) => e.stopPropagation()}>
        <div className={styles.head}>
          <select
            aria-label="人"
            value={userId ?? ''}
            onChange={(e) => onPick({ ...pick, userId: e.target.value || null })}
          >
            <option value="">みんな</option>
            {recap.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.userName}
              </option>
            ))}
          </select>
          <select
            aria-label="日"
            value={day ?? ''}
            onChange={(e) => onPick({ ...pick, day: e.target.value === '' ? null : Number(e.target.value) })}
          >
            <option value="">全期間</option>
            {recap.keys.map((k, i) => (
              <option key={k} value={i}>
                {formatDailyDateLabel(k)}
              </option>
            ))}
          </select>
          <button type="button" onClick={onClose} aria-label="閉じる">
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className={styles.body}>
          <ul className={styles.sums}>
            {FREE_RAID_SLOTS.map((s) => (
              <li key={s.id} className={sums.reps[s.id] ? undefined : styles.none}>
                <span>
                  <SlotDot id={s.id} /> {s.command}
                </span>
                <strong>
                  {formatDailyCount(sums.reps[s.id])}
                  <small>回</small>
                </strong>
                <em>{formatPoints(sums.points[s.id])}pt</em>
              </li>
            ))}
          </ul>
          {day === null ? (
            <DayTable recap={recap} events={events} onDay={(d) => onPick({ ...pick, day: d })} />
          ) : events.length === 0 ? (
            <p className={styles.empty}>記録なし</p>
          ) : (
            <>
              <Hours recap={recap} events={events} day={day} all={userId === null} />
              <ol className={styles.list}>
                {events.map((e) => (
                  <li key={e.id}>
                    <time>{recapClock(e.ms)}</time>
                    {userId === null && <span className={styles.who}>{e.userName}</span>}
                    <span className={styles.slot}>
                      <SlotDot id={e.slotId} /> {e.label}
                    </span>
                    <strong>{formatDailyCount(e.reps)}回</strong>
                    <span className={styles.pt}>{formatPoints(e.points)}pt</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// 1日の図の大きさ（viewBox の単位は px と同じ）。みんなのときは、人ごとに1段
const W = 340;
const LANE = 26;
const NAME = 62;

/** 0時から24時までの、いつ何をしたか。丸の大きさは点。押すと数字が出る。 */
function Hours({
  recap,
  events,
  day,
  all,
}: {
  recap: Recap;
  events: RecapEvent[];
  day: number;
  all: boolean;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const start = getDailyBoundariesJST(recap.keys[day]).start.getTime();
  const lanes = all
    ? recap.members.filter((m) => events.some((e) => e.userId === m.userId))
    : recap.members.filter((m) => m.userId === events[0].userId);
  const left = all ? NAME : 8;
  const right = W - 8;
  const x = (ms: number) => left + ((ms - start) / DAY_MS) * (right - left);
  const lane = all ? LANE : 40;
  const bottom = lanes.length * lane + 4;
  const big = Math.max(1, ...recap.events.map((e) => e.points));
  const radius = (e: RecapEvent) => 4 + 9 * Math.sqrt(e.points / big);
  const hit = events.find((e) => e.id === picked);
  // 小さい丸が大きい丸に隠れないよう、大きいものから描く
  const dots = [...events].sort((a, b) => b.points - a.points);
  return (
    <div className={styles.hours}>
      <p className={styles.read} aria-live="polite">
        {hit ? (
          <>
            <time>{recapClock(hit.ms)}</time>
            {all && `${hit.userName} `}
            {hit.label} <strong>{formatDailyCount(hit.reps)}回</strong> {formatPoints(hit.points)}pt
          </>
        ) : (
          '丸の大きさは点'
        )}
      </p>
      <svg viewBox={`0 0 ${W} ${bottom + 16}`}>
        {[0, 6, 12, 18, 24].map((h) => {
          const gx = x(start + (h / 24) * DAY_MS);
          return (
            <g key={h}>
              <line x1={gx} x2={gx} y1={0} y2={bottom} className={styles.line} />
              <text x={gx} y={bottom + 12} textAnchor={h === 24 ? 'end' : h === 0 && !all ? 'start' : 'middle'}>
                {h}時
              </text>
            </g>
          );
        })}
        {all &&
          lanes.map((m, i) => (
            <text key={m.userId} x={0} y={i * lane + lane / 2 + 4} className={styles.lane}>
              {m.userName.length > 5 ? `${m.userName.slice(0, 4)}…` : m.userName}
            </text>
          ))}
        {dots.map((e) => {
          const cx = x(e.ms);
          const cy = lanes.findIndex((m) => m.userId === e.userId) * lane + lane / 2;
          return (
            <g
              key={e.id}
              className={`${styles.dot} ${color[e.slotId]}`}
              onClick={() => setPicked(e.id)}
              onPointerEnter={(p) => p.pointerType === 'mouse' && setPicked(e.id)}
            >
              <circle cx={cx} cy={cy} r={12} className={styles.touch} />
              <circle cx={cx} cy={cy} r={radius(e)} className={picked === e.id ? styles.dotOn : styles.dotMark} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** 日ごと、種目ごとの回数と、その日の点。行を押すと、その日の細かい記録へ。 */
function DayTable({
  recap,
  events,
  onDay,
}: {
  recap: Recap;
  events: RecapEvent[];
  onDay: (day: number) => void;
}) {
  const sums = recapSums(events);
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">回数</th>
          {FREE_RAID_SLOTS.map((s) => (
            <th key={s.id} scope="col">
              <SlotDot id={s.id} />
              <span>{s.command}</span>
            </th>
          ))}
          <th scope="col">合計pt</th>
        </tr>
      </thead>
      <tbody>
        {recap.keys.map((k, i) => {
          const day = recapSums(events.filter((e) => e.day === i));
          const pt = cellTotal(day.points);
          return (
            <tr key={k}>
              <th scope="row">
                <button type="button" disabled={pt === 0 && cellTotal(day.reps) === 0} onClick={() => onDay(i)}>
                  {formatDailyDateLabel(k)}
                </button>
              </th>
              {FREE_RAID_SLOTS.map((s) => (
                <td key={s.id} className={day.reps[s.id] ? undefined : styles.zero}>
                  {day.reps[s.id] ? formatDailyCount(day.reps[s.id]) : '–'}
                </td>
              ))}
              <td className={pt ? styles.sum : styles.zero}>{pt ? formatDailyCount(pt) : '–'}</td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">合計</th>
          {FREE_RAID_SLOTS.map((s) => (
            <td key={s.id}>{formatDailyCount(sums.reps[s.id])}</td>
          ))}
          <td className={styles.sum}>{formatDailyCount(cellTotal(sums.points))}</td>
        </tr>
      </tfoot>
    </table>
  );
}
