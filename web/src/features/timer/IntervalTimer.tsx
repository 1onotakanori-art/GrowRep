import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  BEATS_PER_BAR,
  BPM_MAX,
  BPM_MIN,
  DEFAULT_BPM,
  INTERVAL_MAX,
  INTERVAL_MIN,
  IntervalTimerEngine,
  beatInBar,
  formatElapsed,
  pendulumAngle,
  type TimerMode,
  type TimerSnapshot,
} from '../../lib/timer-audio';
import {
  DEFAULT_WORK_REST,
  REST_MAX,
  REST_MIN,
  SETS_MAX,
  SETS_MIN,
  WORK_MAX,
  WORK_MIN,
  normalizeWorkRest,
  workRestTotalSeconds,
  type WorkRestConfig,
} from '../../lib/work-rest';
import { createRecord, type TimerRecord } from '../../lib/timer-records';
import { TimerRecordHistory, TimerRecordPanel } from './TimerRecordPanel';
import { useTimerRecords } from './useTimerRecords';
import { useTypingLayout } from './useTypingLayout';
import recordStyles from './TimerRecordPanel.module.css';
import styles from './IntervalTimer.module.css';

const INTERVAL_STORAGE_KEY = 'growrep_timer_interval';
const BPM_STORAGE_KEY = 'growrep_timer_bpm';
const MODE_STORAGE_KEY = 'growrep_timer_mode';
const WORK_REST_STORAGE_KEY = 'growrep_timer_work_rest';
/** まだ保存していない空の記録メモの id（実際の id は作った時刻なので重ならない） */
const BLANK_ID = 0;

function loadMode(): TimerMode {
  const saved = localStorage.getItem(MODE_STORAGE_KEY);
  return saved === 'bpm' || saved === 'workrest' ? saved : 'interval';
}

function loadWorkRest(): WorkRestConfig {
  try {
    const raw = localStorage.getItem(WORK_REST_STORAGE_KEY);
    return raw ? normalizeWorkRest(JSON.parse(raw)) : DEFAULT_WORK_REST;
  } catch {
    return DEFAULT_WORK_REST;
  }
}

/** モード切替の並び。'interval' は保存済み設定との互換のため名前を変えず「ノーマル」と表示 */
const MODES: { mode: TimerMode; label: string; icon: string }[] = [
  { mode: 'interval', label: 'ノーマル', icon: 'fa-stopwatch' },
  { mode: 'workrest', label: 'インターバル', icon: 'fa-arrows-rotate' },
  { mode: 'bpm', label: 'BPM', icon: 'fa-music' },
];

/**
 * インターバルタイマー。音の仕様（音量・周波数・長さ・鳴るタイミング）は
 * GitHub Pages 版 app.js と同一（lib/timer-audio.ts のミラー実装）。
 * 画面いっぱいに回数と時間を表示する。
 *
 * モードは3つ:
 * - ノーマル: N秒ごとに1回（app.js と同じ挙動。以前は「インターバル」と呼んでいた）
 * - インターバル: トレーニング秒 → レスト秒 を指定セット数くり返し、最後の
 *   セットが終わると止まる。毎秒チックを鳴らし、開始・終了と、それぞれの
 *   終了前3秒で音を変える（web 版のみ）
 * - BPM: 指定テンポの1拍ごとに1回。準備のカウントダウンも同じ拍で刻み、
 *   経過時間の位置には電子メトロノーム風の振り子を出す（web 版のみ）
 *
 * ノーマル・BPM の設定は実行中に変更できる。変更した瞬間の回数と
 * 総経過時間は引き継がれ、そこから新しい刻みで数え直す。
 * インターバルは区間の並びが最初に決まるので、動いている間は設定もモードも変えられない。
 * 設定欄は同じ場所に残したまま、触れない表示にする。
 *
 * インターバルの記録メモは、タイマーのすぐ下に常に出す（タイマーには触らない）。
 * 入力中はモード切替と設定欄を畳み、タイマーを1行にして入力欄のすぐ上に置く。
 * ページが短くなるので、キーボードを開いてもスクロールせずに両方が見える。
 */
export default function IntervalTimer({ userId }: { userId: string }) {
  const engine = useMemo(() => new IntervalTimerEngine(), []);
  const [snap, setSnap] = useState<TimerSnapshot>(() => engine.snapshot());
  const [mode, setMode] = useState<TimerMode>(loadMode);
  const [workRest, setWorkRest] = useState<WorkRestConfig>(loadWorkRest);
  const [intervalSec, setIntervalSec] = useState(() => {
    const saved = Number(localStorage.getItem(INTERVAL_STORAGE_KEY));
    return saved >= INTERVAL_MIN && saved <= INTERVAL_MAX ? saved : 3;
  });
  const [bpm, setBpm] = useState(() => {
    const saved = Number(localStorage.getItem(BPM_STORAGE_KEY));
    return saved >= BPM_MIN && saved <= BPM_MAX ? saved : DEFAULT_BPM;
  });
  const memo = useTimerRecords(userId);
  const stageRef = useRef<HTMLDivElement>(null);
  const [typing, setTyping] = useState(false);
  const beatRef = useRef(0);
  const [beating, setBeating] = useState(false);

  useEffect(() => engine.subscribe(setSnap), [engine]);
  useEffect(() => () => engine.destroy(), [engine]);

  // 実行中でも設定変更をそのまま反映する（停止させない）
  const config = useMemo(
    () => ({ mode, intervalSeconds: intervalSec, bpm, workRest }),
    [mode, intervalSec, bpm, workRest],
  );
  useEffect(() => {
    engine.setConfig(config);
  }, [engine, config]);
  useEffect(() => {
    localStorage.setItem(WORK_REST_STORAGE_KEY, JSON.stringify(workRest));
  }, [workRest]);

  useEffect(() => {
    localStorage.setItem(INTERVAL_STORAGE_KEY, String(intervalSec));
  }, [intervalSec]);
  useEffect(() => {
    localStorage.setItem(BPM_STORAGE_KEY, String(bpm));
  }, [bpm]);
  useEffect(() => {
    localStorage.setItem(MODE_STORAGE_KEY, mode);
  }, [mode]);

  // ビープに合わせた拍動アニメーション
  useEffect(() => {
    if (!snap.beatAt || snap.beatAt === beatRef.current) return;
    beatRef.current = snap.beatAt;
    setBeating(true);
    const id = window.setTimeout(() => setBeating(false), 300);
    return () => window.clearTimeout(id);
  }, [snap.beatAt]);

  const prep = snap.phase === 'prep';
  const running = snap.phase === 'running';
  const active = prep || running;
  const isBpm = mode === 'bpm';
  const isWorkRest = mode === 'workrest';
  // インターバルが動いている間は、モードも設定も変えられない
  const workRestLocked = active && isWorkRest;
  const segment = snap.workRest;
  // 記録メモの入力中（インターバル以外には入力欄が無い）
  const compact = isWorkRest && typing;
  const layoutVars = useTypingLayout(compact, stageRef);

  // まだ何も書いていないときは、いまの設定のセット数ぶんの空欄を見せる
  const blank = useMemo(() => createRecord(BLANK_ID, workRest), [workRest]);
  const { create, update } = memo;
  const handleRecordChange = useCallback(
    (id: number, fn: (r: TimerRecord) => TimerRecord) =>
      id === BLANK_ID ? create(workRest, fn) : update(id, fn),
    [create, update, workRest],
  );
  const handleStart = () => {
    if (isWorkRest) memo.begin(workRest);
    engine.start(config);
  };
  const handleReset = () => {
    memo.close();
    engine.reset();
  };
  const setWorkRestField = (field: keyof WorkRestConfig) => (v: number) => {
    const next = normalizeWorkRest({ ...workRest, [field]: v });
    if (next[field] === workRest[field]) return;
    setWorkRest(next);
    memo.configure(next);
  };
  const timeStr = formatElapsed(snap.elapsedSeconds);

  // 振り子は拍の境界でちょうど端に来るので、音と自動的に同期する
  const angle = running ? pendulumAngle(snap.gridElapsedMs, bpm) : 0;
  const activeBeat = running ? beatInBar(snap.gridElapsedMs, bpm) : -1;

  return (
    <div
      className={`${styles.screen} ${compact ? styles.screenTyping : ''}`}
      style={layoutVars}
    >
      <div
        className={styles.modeToggle}
        role="group"
        aria-label="タイマーモード"
      >
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            className={mode === m.mode ? styles.modeOn : ''}
            aria-pressed={mode === m.mode}
            // インターバルへの出入りは止めてから（区間の並びが最初に決まるため）
            disabled={
              mode !== m.mode &&
              active &&
              (isWorkRest || m.mode === 'workrest')
            }
            onClick={() => setMode(m.mode)}
          >
            <i className={`fa-solid ${m.icon}`} /> {m.label}
          </button>
        ))}
      </div>

      {/* key を分けて、モード切替時に入力途中の文字が残らないようにする */}
      {isWorkRest ? (
        <div
          className={`${styles.workRestFields} ${
            workRestLocked ? styles.fieldsLocked : ''
          }`}
        >
          <StepperField
            key="work"
            id="timer-work"
            label="トレーニング"
            unit="秒"
            min={WORK_MIN}
            max={WORK_MAX}
            step={5}
            value={workRest.workSeconds}
            decLabel="トレーニングを5秒減らす"
            incLabel="トレーニングを5秒増やす"
            disabled={workRestLocked}
            onChange={setWorkRestField('workSeconds')}
          />
          <StepperField
            key="rest"
            id="timer-rest"
            label="レスト"
            unit="秒"
            min={REST_MIN}
            max={REST_MAX}
            value={workRest.restSeconds}
            decLabel="レストを1秒減らす"
            incLabel="レストを1秒増やす"
            disabled={workRestLocked}
            onChange={setWorkRestField('restSeconds')}
          />
          <StepperField
            key="sets"
            id="timer-sets"
            label="セット数"
            unit="回"
            min={SETS_MIN}
            max={SETS_MAX}
            value={workRest.sets}
            decLabel="セット数を1減らす"
            incLabel="セット数を1増やす"
            disabled={workRestLocked}
            onChange={setWorkRestField('sets')}
          />
        </div>
      ) : isBpm ? (
        <StepperField
          key="bpm"
          id="timer-bpm"
          label="テンポ"
          unit="BPM"
          min={BPM_MIN}
          max={BPM_MAX}
          value={bpm}
          decLabel="BPMを1下げる"
          incLabel="BPMを1上げる"
          onChange={setBpm}
        />
      ) : (
        <StepperField
          key="interval"
          id="timer-interval"
          label="間隔"
          unit="秒"
          min={INTERVAL_MIN}
          max={INTERVAL_MAX}
          value={intervalSec}
          decLabel="1秒減らす"
          incLabel="1秒増やす"
          onChange={setIntervalSec}
        />
      )}

      <div
        ref={stageRef}
        className={`${styles.stage} ${
          compact ? styles.stageTyping : isWorkRest ? styles.stageFit : ''
        }`}
      >
        {isWorkRest && !prep ? (
          <WorkRestStage snap={snap} config={workRest} beating={beating} />
        ) : prep ? (
          <div className={styles.prepBox}>
            <span className={styles.stageLabel}>準備時間</span>
            <span className={styles.prepNum}>{snap.prepCountdown}</span>
            {isBpm && (
              <span className={styles.metroMeta}>{bpm} BPM で刻み中</span>
            )}
            {isWorkRest && (
              <span className={styles.metroMeta}>
                最後の3秒で音が変わります
              </span>
            )}
          </div>
        ) : (
          <>
            <div className={styles.countBox}>
              <span className={styles.stageLabel}>回数</span>
              {/* 桁数を CSS に渡して、大きい数でも画面からはみ出さないようにする */}
              <span
                className={`${styles.countNum} ${beating ? styles.beat : ''}`}
                style={
                  { '--digits': String(snap.count).length } as CSSProperties
                }
              >
                {snap.count}
              </span>
            </div>
            {isBpm ? (
              <div className={styles.timeBox}>
                <span className={styles.stageLabel}>メトロノーム</span>
                <div
                  className={styles.metronome}
                  role="img"
                  aria-label={`メトロノーム ${bpm} BPM`}
                >
                  <div className={styles.pendulum}>
                    <span className={styles.base} />
                    <div
                      className={styles.arm}
                      style={{ transform: `rotate(${angle}deg)` }}
                    >
                      <span className={styles.weight} />
                    </div>
                    <span className={styles.pivot} />
                  </div>
                  <div className={styles.beatDots}>
                    {Array.from({ length: BEATS_PER_BAR }, (_, i) => (
                      <span
                        key={i}
                        className={i === activeBeat ? styles.dotOn : ''}
                      />
                    ))}
                  </div>
                </div>
                <span className={styles.metroMeta}>
                  {bpm} BPM ・ {timeStr}
                </span>
              </div>
            ) : (
              <div className={styles.timeBox}>
                <span className={styles.stageLabel}>経過時間</span>
                <span
                  className={styles.timeNum}
                  style={{ '--chars': timeStr.length } as CSSProperties}
                >
                  {timeStr}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {isWorkRest && (
        <TimerRecordPanel
          record={memo.current ?? blank}
          activeSet={active && segment ? segment.set : null}
          past={!active && memo.current !== null && !memo.isDraft}
          onChange={handleRecordChange}
          onClose={memo.close}
          onTypingChange={setTyping}
        />
      )}
      {isWorkRest && memo.saveFailed && (
        <p className={recordStyles.saveError} role="alert">
          記録メモを端末に保存できませんでした
        </p>
      )}

      <div
        className={`${styles.controls} ${
          isWorkRest && !compact ? styles.controlsPinned : ''
        }`}
      >
        {!active ? (
          <button
            className={styles.startBtn}
            onClick={handleStart}
          >
            <i className="fa-solid fa-play" /> スタート
          </button>
        ) : (
          <button className={styles.stopBtn} onClick={() => engine.stop()}>
            <i className="fa-solid fa-pause" /> ストップ
          </button>
        )}
        <button className={styles.resetBtn} onClick={handleReset}>
          <i className="fa-solid fa-rotate-right" /> リセット
        </button>
      </div>

      {isWorkRest && !active && (
        <TimerRecordHistory
          records={memo.records}
          onEdit={(id) => {
            memo.select(id);
            stageRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
          }}
          onDelete={memo.remove}
        />
      )}
    </div>
  );
}

interface StepperFieldProps {
  id: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  value: number;
  /** 増減ボタン1回ぶん（既定 1） */
  step?: number;
  decLabel: string;
  incLabel: string;
  disabled?: boolean;
  onChange: (v: number) => void;
}

/**
 * 数値入力＋増減ボタン。
 * 入力中は打った文字をそのまま表示し（"12" と打つ途中で勝手に丸めない）、
 * 範囲内の数値になった時点で即反映、確定（blur/Enter）時に範囲へ丸める。
 */
function StepperField({
  id,
  label,
  unit,
  min,
  max,
  value,
  step: stepSize = 1,
  decLabel,
  incLabel,
  disabled = false,
  onChange,
}: StepperFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n)));

  const step = (delta: number) => {
    setDraft(null);
    onChange(clamp(value + delta));
  };

  const handleInput = (text: string) => {
    setDraft(text);
    const n = Number(text);
    // 範囲内の値になったら入力中でもそのまま反映する
    if (text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max) {
      onChange(Math.round(n));
    }
  };

  const commit = () => {
    if (draft === null) return;
    const n = Number(draft);
    onChange(draft.trim() !== '' && Number.isFinite(n) ? clamp(n) : value);
    setDraft(null);
  };

  return (
    <div className={styles.settingRow}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.stepper}>
        <button
          type="button"
          aria-label={decLabel}
          disabled={disabled || value <= min}
          onClick={() => step(-stepSize)}
        >
          <i className="fa-solid fa-minus" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          disabled={disabled}
          value={draft ?? String(value)}
          onChange={(e) => handleInput(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <button
          type="button"
          aria-label={incLabel}
          disabled={disabled || value >= max}
          onClick={() => step(stepSize)}
        >
          <i className="fa-solid fa-plus" />
        </button>
        <span className={styles.stepperUnit}>{unit}</span>
      </div>
    </div>
  );
}

interface WorkRestStageProps {
  snap: TimerSnapshot;
  config: WorkRestConfig;
  beating: boolean;
}

/**
 * インターバルモードの大画面。残り秒を主役にし、トレーニング中とレスト中で
 * 色を変える。止まっている間は設定から求めた合計時間を見せる。
 */
function WorkRestStage({ snap, config, beating }: WorkRestStageProps) {
  const total = formatElapsed(workRestTotalSeconds(config));
  const state = snap.workRest;

  if (snap.phase === 'done') {
    return (
      <div className={styles.countBox}>
        <span className={styles.stageLabel}>完了</span>
        <span className={`${styles.workRestDone} ${beating ? styles.beat : ''}`}>
          おつかれさま
        </span>
        <span className={styles.metroMeta}>
          {config.sets}セット ・ 合計 {total}
        </span>
      </div>
    );
  }

  if (snap.phase !== 'running' || !state) {
    // 止まっている間（idle）: 何をくり返すかの確認
    return (
      <div className={styles.countBox}>
        <span className={styles.stageLabel}>インターバル</span>
        <span
          className={styles.timeNum}
          style={{ '--chars': total.length } as CSSProperties}
        >
          {total}
        </span>
        <span className={styles.metroMeta}>
          トレーニング {config.workSeconds}秒 → レスト {config.restSeconds}秒 ×{' '}
          {config.sets}セット
        </span>
      </div>
    );
  }

  const isWork = state.segment === 'work';
  const remain = formatElapsed(state.remainingSeconds);
  return (
    <>
      <div className={styles.countBox}>
        <span
          className={`${styles.segmentLabel} ${
            isWork ? styles.segmentWork : styles.segmentRest
          }`}
        >
          {isWork ? 'トレーニング' : 'レスト'}
        </span>
        <span
          className={`${styles.countNum} ${
            isWork ? styles.workNum : styles.restNum
          } ${beating ? styles.beat : ''}`}
          style={{ '--digits': remain.length } as CSSProperties}
        >
          {remain}
        </span>
      </div>
      <div className={`${styles.timeBox} ${styles.metaRow}`}>
        <span className={styles.metroMeta}>
          {isWork
            ? `セット ${state.set} / ${state.totalSets}`
            : `次は セット ${state.set + 1} / ${state.totalSets}`}
        </span>
        <span className={`${styles.metroMeta} ${styles.elapsed}`}>
          経過 {formatElapsed(snap.elapsedSeconds)} / {total}
        </span>
      </div>
    </>
  );
}
