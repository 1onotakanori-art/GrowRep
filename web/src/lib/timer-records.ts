// =====================================================================
// インターバルモードの記録メモ（セットごとの回数＋ひとことメモ）— 純粋ロジック
//
// - スタートを押すたびに1件できる。スタート前に書き始めたものは、そのまま今回の記録になる
// - 何も書かなかったものは残さない
// - 保存先は端末の localStorage だけ（投稿・ランキングには影響しない）
// - タイマーの進行とは独立。ここの処理がタイマーを止めたり設定を変えたりすることはない
// =====================================================================
import { normalizeWorkRest, type WorkRestConfig } from './work-rest';

export interface TimerRecord {
  /** 記録を作った時刻（ミリ秒）。並び順と識別に使う */
  id: number;
  config: WorkRestConfig;
  /** セットごとの回数。未記入は null。長さは config.sets */
  reps: (number | null)[];
  note: string;
}

export const REPS_MAX = 999;
export const NOTE_MAX = 100;
/** 端末に残す件数。超えたら古いものから消える */
export const TIMER_RECORDS_MAX = 50;

/** 同じ端末を別のアカウントで使っても混ざらないよう、ユーザーごとに分ける */
export function timerRecordsKey(userId: string): string {
  return `growrep_timer_records_${userId}`;
}

export function createRecord(id: number, config: WorkRestConfig): TimerRecord {
  const c = normalizeWorkRest(config);
  return { id, config: c, reps: Array.from({ length: c.sets }, () => null), note: '' };
}

export function isEmptyRecord(r: TimerRecord): boolean {
  return r.note.trim() === '' && r.reps.every((v) => v === null);
}

/** 入力欄の文字 → 回数。空なら未記入（null）。全角数字も受け付ける */
export function parseReps(text: string): number | null {
  const digits = text.normalize('NFKC').replace(/\D/g, '');
  return digits === '' ? null : Math.min(REPS_MAX, parseInt(digits, 10));
}

export function setReps(r: TimerRecord, index: number, value: number | null): TimerRecord {
  return { ...r, reps: r.reps.map((v, i) => (i === index ? value : v)) };
}

/** 設定に合わせてセットの数を増減する。書いてある回数とメモは残す */
export function resizeRecord(r: TimerRecord, config: WorkRestConfig): TimerRecord {
  const base = createRecord(r.id, config);
  return { ...base, reps: base.reps.map((_, i) => r.reps[i] ?? null), note: r.note };
}

export function totalReps(r: TimerRecord): number {
  return r.reps.reduce<number>((sum, v) => sum + (v ?? 0), 0);
}

/** 新しい記録を先頭に足す。何も書かなかった古い記録はここで捨てる */
export function startRecord(records: TimerRecord[], record: TimerRecord): TimerRecord[] {
  return [record, ...records.filter((r) => !isEmptyRecord(r))].slice(0, TIMER_RECORDS_MAX);
}

export function serializeRecords(records: TimerRecord[]): string {
  return JSON.stringify(records.filter((r) => !isEmptyRecord(r)));
}

/** 保存データを読む。壊れた行は読み飛ばす */
export function parseRecords(raw: string | null): TimerRecord[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: TimerRecord[] = [];
  for (const item of data as (Partial<TimerRecord> | null)[]) {
    if (!item || typeof item.id !== 'number' || !Array.isArray(item.reps)) continue;
    const base = createRecord(item.id, normalizeWorkRest(item.config));
    const saved = item.reps;
    out.push({
      ...base,
      reps: base.reps.map((_, i) =>
        typeof saved[i] === 'number' ? parseReps(String(saved[i])) : null,
      ),
      note: typeof item.note === 'string' ? item.note.slice(0, NOTE_MAX) : '',
    });
  }
  return out.slice(0, TIMER_RECORDS_MAX);
}
