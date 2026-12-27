import { describe, it, expect } from 'vitest';
import {
  FREE_RAID_SLOTS,
  attackPoints,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  rateAt,
  resolveFreeRaidExercises,
  type FreeRaidConfig,
  type FreeRaidPost,
} from '../free-raid';
import {
  RAID_GACHA_COST,
  RAID_GOLD_TITLE_CHANCE,
  RAID_ITEMS,
  RAID_RANKS,
  RAID_TITLES,
  RAID_TITLE_CHANCE,
  checkPull,
  checkUse,
  drawPrize,
  effectSpan,
  emptyRaidItems,
  isGoldTitle,
  itemCount,
  ownedTitles,
  prizeRank,
  rankChance,
  sanitizeRaidItems,
  titleIdOf,
  type RaidItemsData,
  RAID_GACHA_OPEN_AT as OPEN,
} from '../raid-items';
import type { FreeExerciseMap } from '../types';

const SLOT_IDS = FREE_RAID_SLOTS.map((s) => s.id);
const jst = (s: string) => new Date(`${s}+09:00`);
const ms = (s: string) => jst(s).getTime();
const D = '2026-12-28';
const EXERCISES = Object.fromEntries(
  FREE_RAID_SLOTS.map((s) => [
    s.id,
    { name: s.exerciseNames[0], rule: '', icon: '', tags: [], barbarian: false },
  ]),
) as FreeExerciseMap;
const BASE: FreeRaidConfig = { ...defaultFreeRaidConfig(), stageFrom: Infinity };
const CONFIG: FreeRaidConfig = { ...BASE, recastFrom: null };
const post = (userId: string, slot: string, value: number, at: string): FreeRaidPost => ({
  userId,
  exerciseType: slot,
  value,
  date: jst(at),
});
/** 保存する形で書いて、読み込みと同じ道を通す */
const items = (members: Record<string, unknown>) => sanitizeRaidItems({ members }, SLOT_IDS);
const use = (item: string, slot: string | null, at: string) => ({ item, slot, at: ms(at) });
const pulls = (...prizes: string[]) =>
  Object.fromEntries(prizes.map((prize, i) => [i + 1, { prize, at: ms(`${D}T07:00:00`) }]));
const build = (
  posts: FreeRaidPost[],
  data: RaidItemsData,
  { now = `${D}T23:00:00`, config = CONFIG, dateKey = D } = {},
) =>
  buildFreeRaidState({
    dateKey,
    now: jst(now),
    userId: 'me',
    config,
    exercises: resolveFreeRaidExercises(EXERCISES, config),
    posts,
    // ログインボーナスは、記念の枚数が付かない日のぶんを1枚
    usersMap: { me: { userName: '自分', freeRaidLogins: ['2026-12-27'] } },
    items: data,
  });

describe('ガチャの確率', () => {
  const N = 10000;
  const evenly = () => Array.from({ length: N }, (_, i) => drawPrize([], () => (i + 0.5) / N));
  it('足すと100%で、書いてある確率どおりに出る', () => {
    const items = RAID_ITEMS.reduce((s, i) => s + i.chance, 0);
    expect(items + RAID_TITLE_CHANCE + RAID_GOLD_TITLE_CHANCE).toBe(100);
    expect(RAID_RANKS.map(rankChance)).toEqual([48, 35, 12, 5]);
    const seen: Record<string, number> = {};
    evenly().forEach((p) => {
      const t = titleIdOf(p);
      const key = !t ? p : isGoldTitle(t) ? 'gold' : 'title';
      seen[key] = (seen[key] || 0) + 1;
    });
    RAID_ITEMS.forEach((i) => expect(seen[i.id]).toBe((N * i.chance) / 100));
    expect(seen.title).toBe((N * RAID_TITLE_CHANCE) / 100);
    expect(seen.gold).toBe((N * RAID_GOLD_TITLE_CHANCE) / 100);
  });
  it('ランクは、上ほど出にくい', () => {
    const seen = RAID_RANKS.map((r) => evenly().filter((p) => prizeRank(p) === r).length);
    expect(seen).toEqual([4800, 3500, 1200, 500]);
  });
  it('称号は持っていないものから出て、そろったらアイテムになる', () => {
    const all = Object.keys(RAID_TITLES);
    const gold = all.filter(isGoldTitle);
    const plain = all.filter((t) => !isGoldTitle(t));
    const last = () => 0.999999; // 金の称号
    const mid = () => 0.97; // ふつうの称号
    expect(drawPrize(gold.slice(1), last)).toBe(`title:${gold[0]}`);
    expect(drawPrize(gold, last)).toBe('snack');
    expect(drawPrize(plain.slice(1), mid)).toBe(`title:${plain[0]}`);
    expect(drawPrize(plain, mid)).toBe('protein');
    const got: string[] = [];
    gold.forEach(() => got.push(drawPrize(got, last).slice(6)));
    expect([...got].sort()).toEqual([...gold].sort());
  });
});

describe('コインと番号', () => {
  it('足りる分だけ引け、同じ番号では2度引けない', () => {
    const none = emptyRaidItems();
    expect(checkPull(none, 1, RAID_GACHA_COST, OPEN)).toBe(null);
    expect(checkPull(none, 1, RAID_GACHA_COST - 1, OPEN)).toBe('coins');
    const one = items({ me: { pulls: pulls('protein') } }).me;
    // 2度押し・別の端末: 先に1回目が記録されていたら、同じ1回目は断る
    expect(checkPull(one, 1, 99, OPEN)).toBe('stale');
    expect(checkPull(one, 2, RAID_GACHA_COST * 2 - 1, OPEN)).toBe('coins');
    expect(checkPull(one, 2, RAID_GACHA_COST * 2, OPEN)).toBe(null);
  });
  it('解禁の時刻（12/28 朝7:00）より前は引けない', () => {
    const none = emptyRaidItems();
    expect(OPEN).toBe(jst('2026-12-28T07:00:00').getTime());
    expect(checkPull(none, 1, 99, OPEN - 1)).toBe('early');
    expect(checkPull(none, 1, 99, OPEN)).toBe(null);
  });
  it('残りの枚数は、もらった枚数から引いた回数ぶんを引く。中身の読めない記録も1回と数える', () => {
    const three = ['squat', 'pushup', 'dips'].map((s) => post('me', s, 10, `${D}T10:00:00`));
    expect(build(three, {}).coins).toMatchObject({ total: 3, earned: 3 });
    const data = items({ me: { pulls: pulls('???') } });
    expect(build(three, data).coins).toMatchObject({ total: 3 - RAID_GACHA_COST, earned: 3 });
    expect(data.me.prizes).toEqual([]);
    // 引いたあとに投稿を消しても、マイナスにはならず、もらい直すまで引けない
    const gone = build([], data);
    expect(gone.coins).toMatchObject({ total: 0, earned: 1 });
    expect(checkPull(gone.myItems, 2, gone.coins.earned, OPEN)).toBe('coins');
  });
  it('使った分だけ減り、持っていないもの・同じ番号・効いている間は断る', () => {
    const data = items({
      me: {
        pulls: pulls('protein', 'protein', 'snack', 'title:mochi'),
        uses: { 1: use('protein', 'squat', `${D}T09:00:00`) },
        title: 'mochi',
      },
      other: { pulls: pulls('snack'), title: 'mochi' },
    });
    const T = ms(`${D}T10:00:00`);
    expect(itemCount(data.me, 'protein')).toBe(1);
    expect(ownedTitles(data.me)).toEqual(['mochi']);
    expect([data.me.title, data.other.title]).toEqual(['mochi', null]);
    expect(checkUse(data, 'me', 1, 'protein', 'dips', T)).toBe('stale');
    expect(checkUse(data, 'me', 2, 'massage', 'dips', T)).toBe('none');
    expect(checkUse(data, 'me', 2, 'protein', 'squat', T)).toBe('active');
    expect(checkUse(data, 'me', 2, 'protein', 'squat', ms('2026-12-29T00:00:00'))).toBe(null);
    expect(checkUse(data, 'me', 2, 'protein', 'dips', T)).toBe(null);
    // だれかの差し入れが効いている間は、もう1つ使わせない
    data.other.uses.push({ item: 'snack', slot: null, at: ms(`${D}T08:00:00`) });
    expect(checkUse(data, 'me', 2, 'snack', null, T)).toBe('active');
  });
  it('おかしな記録があっても止まらない', () => {
    expect(sanitizeRaidItems(null, SLOT_IDS)).toEqual({});
    expect(sanitizeRaidItems({ members: { me: 3 } }, SLOT_IDS).me).toEqual(emptyRaidItems());
    const odd = items({ me: { uses: { 1: { item: 'protein', slot: 'x', at: 1 }, a: 1 } } }).me;
    expect([odd.uses.length, odd.nextUse]).toEqual([0, 2]);
  });
});

describe('アイテムの効き目', () => {
  // 12/28 の弱点は懸垂。弱点と連鎖が混ざらない種目と人数で確かめる
  const posts = [
    post('me', 'squat', 100, `${D}T09:00:00`),
    post('me', 'squat', 100, `${D}T11:00:00`),
    post('me', 'dips', 40, `${D}T11:00:00`),
    post('other', 'squat', 100, `${D}T12:00:00`),
    post('me', 'squat', 100, '2026-12-29T09:00:00'),
  ];
  const late = { now: '2026-12-29T10:00:00', dateKey: '2026-12-29' };
  it('プロテインは、使った後の自分のその種目だけ、その日の終わりまで', () => {
    const data = items({ me: { uses: { 1: use('protein', 'squat', `${D}T10:00:00`) } } });
    const before = build(posts, {}, late);
    const after = build(posts, data, late);
    expect(before.points).toBe(500);
    expect(after.points).toBe(510);
    expect(after.me.slotPoints).toMatchObject({ squat: 310, dips: 100 });
    // 使う前の点は、使っても動かない
    expect(build(posts.slice(0, 1), data).points).toBe(100);
  });
  it('差し入れは全員に効き、重ねても倍率は増えない', () => {
    const data = items({
      other: { uses: { 1: use('snack', null, `${D}T10:00:00`) } },
      me: { uses: { 1: use('snack', null, `${D}T10:30:00`), 2: use('protein', 'squat', `${D}T10:40:00`) } },
    });
    const s = build(posts, data, late);
    // 100 + 100×1.21 + 100×1.1 + 100×1.1 + 翌日100
    expect(s.points).toBe(541);
  });
  it('ボタンの点と、実際に入る点が同じになる', () => {
    const data = items({
      other: { uses: { 1: use('snack', null, `${D}T10:00:00`) } },
      me: { uses: { 1: use('protein', 'squat', `${D}T10:00:00`) } },
    });
    const config = BASE;
    const now = `${D}T11:00:00`;
    const before = build(posts.slice(0, 1), data, { now, config });
    const squat = before.slots.find((s) => s.slot.id === 'squat')!;
    expect(squat.boost).toBeCloseTo(1.21);
    const shown = attackPoints(before, squat, 50);
    const after = build([...posts.slice(0, 1), post('me', 'squat', 50, now)], data, { now, config });
    expect(after.points - before.points).toBeCloseTo(shown, 1);
  });
  it('マッサージは、その種目のリキャストだけを元どおりにし、前の点は変えない', () => {
    const config = BASE;
    const now = `${D}T09:30:00`;
    const done = [post('me', 'squat', 200, `${D}T09:00:00`), post('me', 'dips', 80, `${D}T09:00:00`)];
    const data = items({ me: { uses: { 1: use('massage', 'squat', `${D}T09:20:00`) } } });
    const before = build(done, {}, { now, config });
    const after = build(done, data, { now, config });
    expect(after.points).toBe(before.points);
    expect(before.me.recast.squat).toBeLessThan(1);
    expect(after.me.recast.squat).toBe(1);
    expect(after.me.recast.dips).toBe(before.me.recast.dips);
    // 使った後の攻撃は満額から始まり、そのあとはまた下がる
    const next = build([...done, post('me', 'squat', 100, now)], data, { now, config });
    expect(next.points - after.points).toBeCloseTo(95, 1);
    expect(next.me.recast.squat).toBeCloseTo(0.9);
  });
  /** その時刻の攻撃に掛かる、アイテムの倍率（%） */
  const at = (when: string, uses: Record<string, unknown>) => {
    const points = (data: RaidItemsData) =>
      build([post('me', 'squat', 100, when)], data, {
        now: '2027-01-03T23:59:00',
        dateKey: '2027-01-03',
      }).points;
    return Math.round((points(items({ me: { uses } })) / points({})) * 100);
  };
  it('水分補給は3時間、クレアチンは使った日から3日間', () => {
    const water = { 1: use('water', null, `${D}T09:00:00`) };
    expect(at(`${D}T08:59:00`, water)).toBe(100);
    expect(at(`${D}T11:59:00`, water)).toBe(105);
    expect(at(`${D}T12:00:00`, water)).toBe(100);
    const creatine = { 1: use('creatine', null, '2026-12-30T21:00:00') };
    expect(at('2026-12-30T20:00:00', creatine)).toBe(100);
    expect(at('2027-01-01T23:59:00', creatine)).toBe(105);
    expect(at('2027-01-02T00:00:00', creatine)).toBe(100);
  });
  it('早寝は、次の日の最初の攻撃だけ。まとめて投稿したセットは1回の攻撃とみなす', () => {
    const data = items({ me: { uses: { 1: use('sleep', null, `${D}T22:00:00`) } } });
    const s = build(
      [
        post('me', 'squat', 100, `${D}T23:00:00`),
        post('me', 'squat', 50, '2026-12-29T08:00:00'),
        post('me', 'squat', 50, '2026-12-29T08:00:00'),
        post('me', 'squat', 100, '2026-12-29T09:00:00'),
        post('other', 'squat', 100, '2026-12-29T09:00:00'),
      ],
      data,
      { now: '2026-12-29T10:00:00', dateKey: '2026-12-29' },
    );
    expect(s.points).toBe(100 + 120 + 100 + 100);
    expect(s.me.slept).toBe(false);
    const morning = build([], data, { now: '2026-12-29T07:30:00', dateKey: '2026-12-29' });
    expect(morning.me.slept).toBe(true);
    expect(attackPoints(morning, morning.slots[4], 100)).toBe(120);
  });
  it('チートデイは12時間0pt、そのあと24時間2倍。0ptの間も回数とコインは付く', () => {
    const cheat = { 1: use('cheatday', null, `${D}T09:00:00`) };
    expect(at(`${D}T20:59:00`, cheat)).toBe(0);
    expect(at(`${D}T21:00:00`, cheat)).toBe(200);
    expect(at('2026-12-29T20:59:00', cheat)).toBe(200);
    expect(at('2026-12-29T21:00:00', cheat)).toBe(100);
    const s = build(
      ['squat', 'pushup', 'dips'].map((x) => post('me', x, 10, `${D}T10:00:00`)),
      items({ me: { uses: cheat } }),
      { now: `${D}T11:00:00`, config: BASE },
    );
    expect([s.points, s.remaining, s.coins.earned]).toEqual([0, s.goal, 3]);
    expect(s.me.reps.squat).toBe(10);
    // 0ptの間は、リキャストは減らない
    expect(s.me.recast.squat).toBe(1);
    expect(s.attacks[0].cheat).toBe('rest');
    // 開いたままでも、時間が来たら2倍の表示に替わる
    expect(attackPoints(s, s.slots[4], 10)).toBe(0);
    expect(rateAt(s, s.slots[4], ms(`${D}T21:00:00`))).toBe(2);
  });
  it('チートデイで0ptの人も、連鎖攻撃の人数には数える', () => {
    const config = { ...CONFIG, chainFrom: ms(`${D}T00:00:00`), chainMinutes: 180 };
    const team = ['me', 'a', 'b'].map((u) => post(u, 'squat', 100, `${D}T10:00:00`));
    const data = items({ me: { uses: { 1: use('cheatday', null, `${D}T09:00:00`) } } });
    expect(build(team, data, { config }).points).toBe(220);
  });
  it('0ptの間の攻撃では、早寝を使ってしまわない', () => {
    const data = items({
      me: {
        uses: {
          1: use('sleep', null, `${D}T23:00:00`),
          2: use('cheatday', null, `${D}T23:30:00`),
        },
      },
    });
    const s = build(
      [
        post('me', 'squat', 100, '2026-12-29T11:10:00'),
        post('me', 'squat', 100, '2026-12-29T12:00:00'),
      ],
      data,
      { now: '2026-12-29T13:00:00', dateKey: '2026-12-29' },
    );
    expect(s.points).toBe(240);
  });
  it('使える時刻と、レイドの終わりに間に合うかを確かめる', () => {
    const data = items({
      me: { pulls: pulls('sleep', 'sleep', 'cheatday', 'cheatday', 'water', 'water') },
    });
    const can = (item: 'sleep' | 'cheatday' | 'water', when: string) =>
      checkUse(data, 'me', data.me.nextUse, item, null, ms(when));
    expect(can('sleep', `${D}T19:59:00`)).toBe('night');
    expect(can('sleep', `${D}T20:00:00`)).toBe(null);
    expect(can('sleep', '2027-01-03T21:00:00')).toBe('late');
    // 2倍が12時間は残る、1/2の終わりまで
    expect(can('cheatday', '2027-01-03T00:00:00')).toBe(null);
    expect(can('cheatday', '2027-01-03T00:00:01')).toBe('late');
    const last = { item: 'cheatday' as const, at: ms('2027-01-02T18:00:00') };
    expect(effectSpan(last).until).toBe(ms('2027-01-04T00:00:00'));
    data.me.uses.push(
      { item: 'sleep', slot: null, at: ms(`${D}T20:30:00`) },
      { item: 'cheatday', slot: null, at: ms(`${D}T20:30:00`) },
      { item: 'water', slot: null, at: ms(`${D}T20:30:00`) },
    );
    expect(can('sleep', `${D}T23:00:00`)).toBe('active');
    expect(can('sleep', '2026-12-29T20:00:00')).toBe(null);
    expect(can('cheatday', '2026-12-30T08:29:00')).toBe('active');
    expect(can('cheatday', '2026-12-30T08:30:00')).toBe(null);
    expect(can('water', `${D}T23:29:00`)).toBe('active');
    expect(can('water', `${D}T23:30:00`)).toBe(null);
  });
  it('アイテムの記録が無ければ、これまでの点と体力は1つも変わらない', () => {
    const config = BASE;
    const now = build(posts, {}, { ...late, config });
    const only = build(posts, items({ me: { pulls: pulls('protein', 'title:mochi') } }), { ...late, config });
    expect([only.points, only.remaining, only.hpLog]).toEqual([now.points, now.remaining, now.hpLog]);
  });
});
