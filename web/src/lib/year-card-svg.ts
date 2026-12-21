// =====================================================================
// 年間の振り返りカード（縦長 1080x1920 の SVG 文字列）
//
// analytics/year-card.js の renderCardSvg の移植。見た目を変えるときは
// 両方をそろえること（あちらは PNG に書き出す用、こちらはアプリで見せる用）。
// firebase を import しないので Vitest からそのまま検証できる。
// =====================================================================
import type { YearMember, YearRadarAxis } from './year-summary';

const W = 1080;
const H = 1920;
const FONT =
  "'Hiragino Sans', 'Noto Sans CJK JP', 'Noto Sans JP', 'Yu Gothic', 'Yu Gothic UI', 'Meiryo', sans-serif";
export type YearCardTheme = 'dark' | 'light';

interface Palette {
  bg: string;
  panel: string;
  line: string;
  text: string;
  sub: string;
  muted: string;
  accent: string;
  accent2: string;
  gold: string;
  /** 苦手の部位の色 */
  weak: string;
  /** レーダーの点線（自分の平均） */
  mid: string;
  glow: number;
}

/** ダークは analytics/year-card.js（PNG）と同じ。ライトはアプリのライトテーマ（tokens.css）に合わせる */
const PALETTES: Record<YearCardTheme, Palette> = {
  dark: {
    bg: '#0f1220',
    panel: '#171a2b',
    line: '#262a42',
    text: '#f3f4fb',
    sub: '#a3a8c3',
    muted: '#6f7493',
    accent: '#8e7bff',
    accent2: '#6c5ce7',
    gold: '#ffd166',
    weak: '#7fb8ff',
    mid: '#5a5f8a',
    glow: 0.45,
  },
  light: {
    bg: '#f4f5fb',
    panel: '#ffffff',
    line: '#e6e8f0',
    text: '#1c2130',
    sub: '#5a6274',
    muted: '#8b93a7',
    accent: '#6c5ce7',
    accent2: '#8e7bff',
    gold: '#c98a00',
    weak: '#2f80ed',
    mid: '#a9aecb',
    glow: 0.12,
  },
};

// 描画中のパレット（renderYearCardSvg の先頭で切り替える）
let C: Palette = PALETTES.dark;

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const num = (n: number | null | undefined) =>
  String(Math.round(n ?? 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const rankLabel = (r: number | null | undefined) =>
  r === 1 ? 'メンバー1位' : r && r <= 3 ? `メンバー${r}位` : '';

interface TextOpts {
  size?: number;
  weight?: number;
  fill?: string;
  anchor?: 'start' | 'middle' | 'end';
  ls?: number;
}

function text(x: number, y: number, s: unknown, o: TextOpts = {}) {
  const { size = 32, weight = 400, fill = C.text, anchor = 'start', ls = 0 } = o;
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" letter-spacing="${ls}">${esc(s)}</text>`;
}

/**
 * 1つの <text> の中に、大きさや色の違う文字を続けて並べる（数字と単位など）。
 * 位置は描画側が文字幅から決めるので、端末のフォントが違ってもずれない。
 */
function runs(x: number, y: number, parts: { s: unknown; size: number; weight?: number; fill?: string; dx?: number; ls?: number }[]) {
  const spans = parts
    .map(
      (p) =>
        `<tspan font-size="${p.size}" font-weight="${p.weight ?? 400}" fill="${p.fill ?? C.text}"${p.dx ? ` dx="${p.dx}"` : ''}${p.ls ? ` letter-spacing="${p.ls}"` : ''}>${esc(p.s)}</tspan>`
    )
    .join('');
  return `<text x="${x}" y="${y}" font-family="${FONT}">${spans}</text>`;
}

function panel(x: number, y: number, w: number, h: number) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="28" fill="${C.panel}" stroke="${C.line}" stroke-width="2"/>`;
}

const unitsOf = (ch: string) => (/[\x20-\x7e]/.test(ch) ? 0.55 : 1);

/** 全角を1、半角を0.55として幅を見積もり、max 幅で折り返す */
export function wrap(s: unknown, maxUnits: number): string[] {
  const lines: string[] = [];
  let cur = '';
  let units = 0;
  for (const ch of String(s ?? '')) {
    const u = unitsOf(ch);
    // 句読点・閉じかっこは行頭に置かない（前の行にはみ出させる）
    if (units + u > maxUnits && !/[、。，．」』）)！？ー]/.test(ch)) {
      // 開きかっこは行末に残さない（次の行の頭へ送る）
      const m = cur.match(/[（(「『]+$/);
      const carry = m ? m[0] : '';
      lines.push(cur.slice(0, cur.length - carry.length));
      cur = carry;
      units = [...carry].reduce((a, c) => a + unitsOf(c), 0);
    }
    cur += ch;
    units += u;
  }
  if (cur) lines.push(cur);
  return lines;
}

function statBlock(x: number, y: number, w: number, label: string, value: string, unit: string, rank: string) {
  return (
    panel(x, y, w, 170) +
    text(x + 24, y + 44, label, { size: 24, fill: C.sub }) +
    runs(x + 24, y + 112, [
      { s: value, size: 58, weight: 700 },
      { s: unit, size: 24, fill: C.sub, dx: 6 },
    ]) +
    (rank ? text(x + 24, y + 150, rank, { size: 21, weight: 700, fill: C.gold }) : '')
  );
}

/** 投稿のマス目グラフ：1マス=10回。端数（1〜9回）は一番上のマスの濃さで表す */
function gridChart(x: number, y: number, w: number, h: number, monthly: number[]) {
  const PER = 10;
  const maxCells = Math.max(1, ...monthly.map((v) => Math.ceil(v / PER)));
  const colGap = 18;
  const colW = (w - 64 - colGap * 11) / 12;
  const areaTop = y + 96;
  const areaH = h - 96 - 64;
  const gap = 4;
  const cell = Math.min(colW, (areaH - gap * (maxCells - 1)) / maxCells);
  const peak = monthly.indexOf(Math.max(...monthly));
  let g = '';
  monthly.forEach((v, i) => {
    const cx = x + 32 + i * (colW + colGap);
    const full = Math.floor(v / PER);
    const rest = v % PER;
    const cells = full + (rest ? 1 : 0);
    for (let c = 0; c < cells; c++) {
      const cy = areaTop + areaH - (c + 1) * cell - c * gap;
      const op = c < full ? 1 : 0.12 + (rest / PER) * 0.78;
      g += `<rect x="${cx}" y="${cy}" width="${colW}" height="${cell}" rx="${Math.min(6, cell / 4)}" fill="url(#yc-accent)" fill-opacity="${op}"/>`;
    }
    g += text(cx + colW / 2, y + h - 26, `${i + 1}月`, {
      size: 21,
      fill: i === peak ? C.text : C.muted,
      anchor: 'middle',
    });
  });
  const legend = text(x + w - 32, y + 52, '1マス＝10回　端数は色の濃さ', { size: 21, fill: C.muted, anchor: 'end' });
  return panel(x, y, w, h) + text(x + 32, y + 54, '月ごとの投稿', { size: 28, fill: C.sub }) + legend + g;
}

/** 部位レーダー（五角形）。score は偏差値（自分の平均が 50）。20〜80 を中心〜外周に描く */
function radarChart(x: number, y: number, w: number, h: number, radar: YearRadarAxis[]) {
  const cx = x + w / 2;
  const top = y + 100;
  const bottom = y + h - 70;
  const cy = (top + bottom) / 2 + 14;
  const R = Math.min(w / 2 - 130, (bottom - top) / 2 - 62);
  const n = radar.length;
  const pt = (i: number, r: number): [number, number] => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  let g = '';
  for (const lv of [25, 50, 75, 100]) {
    const pts = radar.map((_, i) => pt(i, (R * lv) / 100).map((v) => v.toFixed(1)).join(',')).join(' ');
    g += `<polygon points="${pts}" fill="none" stroke="${lv === 50 ? C.mid : C.line}" stroke-width="${lv === 50 ? 3 : 2}" ${lv === 50 ? 'stroke-dasharray="8 8"' : ''}/>`;
  }
  radar.forEach((_, i) => {
    const [ex, ey] = pt(i, R);
    g += `<line x1="${cx}" y1="${cy}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${C.line}" stroke-width="2"/>`;
  });
  const rOf = (sc: number | null) => Math.min(1, Math.max(0.04, ((sc ?? 20) - 20) / 60));
  const vpts = radar.map((r, i) => pt(i, R * rOf(r.score)));
  g += `<polygon points="${vpts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="${C.accent}" fill-opacity="0.35" stroke="${C.accent}" stroke-width="4" stroke-linejoin="round"/>`;
  vpts.forEach(([px, py], i) => {
    if (radar[i].score !== null) g += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="7" fill="${C.text}"/>`;
  });
  const scored = radar.filter((r) => r.score !== null) as (YearRadarAxis & { score: number })[];
  const best = scored.length ? scored.reduce((a, b) => (b.score > a.score ? b : a)) : null;
  const worst = scored.length > 1 ? scored.reduce((a, b) => (b.score < a.score ? b : a)) : null;
  radar.forEach((r, i) => {
    const [lx, ly] = pt(i, R + 62);
    const anchor = Math.abs(lx - cx) < 10 ? 'middle' : lx > cx ? 'start' : 'end';
    const dx = anchor === 'start' ? -20 : anchor === 'end' ? 20 : 0;
    const color = best && r.id === best.id ? C.gold : worst && r.id === worst.id ? C.weak : C.text;
    g += text(lx + dx, ly - 4, r.label, { size: 30, weight: 700, fill: color, anchor });
    g += text(lx + dx, ly + 30, r.score === null ? '記録なし' : `${r.score}`, { size: 23, fill: C.sub, anchor });
  });
  let caption = '';
  if (best) caption += `得意 ${best.label}`;
  if (worst && best && worst.id !== best.id) caption += `　／　苦手 ${worst.label}`;
  return (
    panel(x, y, w, h) +
    text(x + 32, y + 54, '得意・苦手（部位別）', { size: 28, fill: C.sub }) +
    text(x + 32, y + 90, '偏差値・点線＝自分の平均(50)', { size: 21, fill: C.muted }) +
    g +
    text(cx, y + h - 32, caption, { size: 26, weight: 700, fill: C.text, anchor: 'middle' })
  );
}

export function renderYearCardSvg(m: YearMember, periodLabel: string, theme: YearCardTheme = 'dark'): string {
  C = PALETTES[theme];
  const a = m.activity;
  const e = m.exercises;
  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(m.userName)}さんの${m.year}年のまとめ">`
  );
  out.push(`<defs>
    <linearGradient id="yc-accent" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.accent2}"/><stop offset="1" stop-color="${C.accent}"/></linearGradient>
    <radialGradient id="yc-glow" cx="0.85" cy="0.05" r="0.7"><stop offset="0" stop-color="${C.accent2}" stop-opacity="${C.glow}"/><stop offset="1" stop-color="${C.bg}" stop-opacity="0"/></radialGradient>
  </defs>`);
  out.push(`<rect width="${W}" height="${H}" fill="${C.bg}"/><rect width="${W}" height="${H}" fill="url(#yc-glow)"/>`);

  // ---- ヘッダー：左に名前、右に投稿・活動した日・最長連続 ----
  out.push(
    runs(60, 96, [
      { s: `GrowRep ${m.year}`, size: 30, weight: 700, fill: C.accent, ls: 2 },
      { s: '今年いちねんのまとめ', size: 26, fill: C.sub, dx: 24 },
    ])
  );
  const nameLines = wrap(m.userName, 6);
  const nameSize = nameLines.length > 1 ? 48 : 60;
  nameLines.slice(0, 2).forEach((l, i) => out.push(text(60, 200 + i * 58, l, { size: nameSize, weight: 700 })));
  if (m.title) {
    const ty = nameLines.length > 1 ? 296 : 240;
    const tw = Math.min(380, 44 + [...m.title].length * 26);
    out.push(`<rect x="60" y="${ty}" width="${tw}" height="50" rx="25" fill="url(#yc-accent)"/>`);
    out.push(text(60 + tw / 2, ty + 34, m.title, { size: 24, weight: 700, anchor: 'middle' }));
  }
  const sx = 440;
  const sw = (W - 60 - sx - 2 * 14) / 3;
  out.push(statBlock(sx, 140, sw, '投稿', num(a.posts), '回', rankLabel(a.postsRank)));
  out.push(statBlock(sx + sw + 14, 140, sw, '活動した日', num(a.activeDays), '日', rankLabel(a.activeDaysRank)));
  out.push(statBlock(sx + (sw + 14) * 2, 140, sw, '最長連続', num(a.longestStreak), '日', rankLabel(a.longestStreakRank)));

  // ---- 月ごとの投稿（マス目） ----
  out.push(gridChart(60, 370, W - 120, 470, a.monthly));

  // ---- 横一列：週間チャンプ・月間チャンプ・デイリークリア・作った種目 ----
  const y4 = 866;
  const w4 = (W - 120 - 3 * 16) / 4;
  const tile = (x: number, label: string, value: string, unit: string, sub: string) =>
    panel(x, y4, w4, 176) +
    text(x + 22, y4 + 44, label, { size: 23, fill: C.sub }) +
    runs(x + 22, y4 + 114, [
      { s: value, size: 56, weight: 700 },
      { s: unit, size: 24, fill: C.sub, dx: 6 },
    ]) +
    (sub ? text(x + 22, y4 + 152, sub, { size: 19, fill: C.muted }) : '');
  out.push(tile(60, '週間チャンプ', num(m.weekly.champWeeks), '回', `${m.weekly.confirmedWeeks}週のうち`));
  out.push(tile(60 + (w4 + 16), '月間チャンプ', num(m.weekly.monthlyChamps), '回', `${m.weekly.monthsDecided}か月のうち`));
  out.push(tile(60 + (w4 + 16) * 2, 'デイリークリア', num(m.daily.clearDays), '日', '7月末から'));
  out.push(tile(60 + (w4 + 16) * 3, '作った種目', num(m.social.exercisesCreated), '種目', ''));

  // ---- 下段：左にレーダー、右にいちばんやった種目・自己ベスト更新 ----
  const y5 = 1068;
  const hl = 640;
  const wl = 540;
  out.push(radarChart(60, y5, wl, hl, m.radar));
  const xr = 60 + wl + 16;
  const wr = W - 60 - xr;
  const ht = 250;
  out.push(panel(xr, y5, wr, ht));
  out.push(text(xr + 28, y5 + 50, 'いちばんやった種目', { size: 24, fill: C.sub }));
  if (e.top) {
    const name = e.top.name;
    // 1行に収まる大きさ（40→28）を探し、収まらなければ2行（34）にして枠（高さ250）に収める
    const fit = ([[40, 8], [34, 9.5], [30, 11], [28, 12]] as const).find(([, u]) => wrap(name, u).length === 1);
    const two = !fit;
    // 2行のときは、かっこの前で切れるならそこで切る（「プッシュアップ」/「(レイド)」）
    const pi = name.search(/[（(]/);
    const byParen = pi > 0 ? [name.slice(0, pi), name.slice(pi)] : null;
    const tl = !two ? [name] : byParen && byParen.every((s) => wrap(s, 9.5).length === 1) ? byParen : wrap(name, 9.5);
    const lines = tl.slice(0, 2);
    if (tl.length > 2) lines[1] = lines[1].slice(0, -1) + '…';
    const size = fit ? fit[0] : 34;
    const lh = two ? 40 : 46;
    const y0 = y5 + (two ? 96 : 104);
    lines.forEach((l, i) => out.push(text(xr + 28, y0 + i * lh, l, { size, weight: 700 })));
    const yb = y0 + (lines.length - 1) * lh;
    out.push(text(xr + 28, yb + (two ? 50 : 58), `合計 ${num(e.top.total)}${e.top.unit}`, { size: two ? 28 : 30, weight: 700, fill: C.accent }));
    out.push(text(xr + 28, yb + (two ? 86 : 98), `${num(e.top.posts)}回投稿・ベスト ${num(e.top.best)}${e.top.unit}`, { size: 22, fill: C.sub }));
  }
  const yg = y5 + ht + 16;
  const hg = hl - ht - 16;
  out.push(panel(xr, yg, wr, hg));
  // 自己ベスト更新：年間の回数（メンバー内順位）と、更新の多かった種目
  const pb = e.personalBests || { total: 0, rank: null, top: [] };
  out.push(text(xr + 28, yg + 50, '自己ベスト更新', { size: 24, fill: C.sub }));
  out.push(
    runs(xr + 28, yg + 118, [
      { s: num(pb.total), size: 60, weight: 700, fill: C.gold },
      { s: '回', size: 26, fill: C.gold, dx: 8 },
    ])
  );
  if (pb.rank) out.push(text(xr + wr - 28, yg + 116, `メンバー${pb.rank}位`, { size: 22, fill: C.gold, anchor: 'end' }));
  if (pb.top.length === 0) out.push(text(xr + 28, yg + 190, '更新の記録はまだなし', { size: 24, fill: C.muted }));
  pb.top.slice(0, 2).forEach((t, i) => {
    const gy = yg + 186 + i * 84;
    const nl = wrap(t.name, 7);
    out.push(text(xr + 28, gy, nl[0] + (nl.length > 1 ? '…' : ''), { size: 26, weight: 700 }));
    out.push(text(xr + 28, gy + 36, `${num(t.from)} → ${num(t.to)}${t.unit}`, { size: 22, fill: C.sub }));
    out.push(text(xr + wr - 28, gy + 20, `${t.count}回更新`, { size: 26, weight: 700, fill: C.text, anchor: 'end' }));
  });

  // ---- ひとこと ----
  if (m.message) {
    wrap(m.message, 28)
      .slice(0, 2)
      .forEach((l, i) => out.push(text(W / 2, 1790 + i * 46, l, { size: 32, anchor: 'middle' })));
  }
  out.push(text(W / 2, H - 40, `GrowRep  ${periodLabel}`, { size: 22, fill: C.muted, anchor: 'middle', ls: 1 }));
  out.push('</svg>');
  return out.join('\n');
}
