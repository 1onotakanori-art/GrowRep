import { describe, it, expect } from 'vitest';
import legacyApp from '../../../../app.js?raw';
import {
  FREE_RAID_END_DATE_KEY,
  FREE_RAID_SLOTS,
  FREE_RAID_START_DATE_KEY,
  FREE_RAID_START_HOUR,
  applyRecast,
  attackPoints,
  bossForm,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  formatPoints,
  formatRate,
  freeRaidDateKeys,
  freeRaidHpAt,
  isFreeRaidDay,
  isFreeRaidOpen,
  pointsPerRep,
  freeRaidChainAt,
  chainTimes,
  regenPerHourAt,
  resolveFreeRaidExercises,
  sanitizeFreeRaidConfig,
  splitPoints,
  weakSlotOf,
  type FreeRaidConfig,
  type FreeRaidPost,
} from '../free-raid';
import type { FreeExerciseMap } from '../types';

const ex = (name: string, barbarian = false) => ({
  name,
  rule: '',
  icon: '',
  tags: [],
  barbarian,
});
const EXERCISES: FreeExerciseMap = {
  p: ex('プッシュアップ（レイド）'),
  p2: ex('プッシュアップ'),
  px: ex('ダイヤモンドプッシュアップ'),
  d: ex('ディップス(レイド)'),
  c: ex('懸垂(レイド)'),
  k: ex('膝コロ'),
  s: ex('スクワット(レイド)'),
};
const CONFIG: FreeRaidConfig = {
  ...defaultFreeRaidConfig(),
  goal: 100,
  regen: [{ from: 0, perHour: 10 }],
  personal: { me: { pushup: 0.8, dips: 1.2 } },
  // リキャストは下の専用のテストで確かめる
  recastFrom: null,
  // 本番は3時間。ここでは1時間で確かめる
  chainMinutes: 60,
  chainFrom: Date.parse('2026-12-27T00:00:00+09:00'),
  // 姿ごとの超回復と反撃は raid-stage.test.ts で確かめる
  stageFrom: Infinity,
};
const KEYS = resolveFreeRaidExercises(EXERCISES, CONFIG);
const jst = (s: string) => new Date(`${s}+09:00`);
const post = (
  userId: string,
  exerciseType: string,
  value: number,
  at: string,
): FreeRaidPost => ({ userId, exerciseType, value, date: jst(at) });
const build = (posts: FreeRaidPost[], now = '2026-12-27T23:59:59') =>
  buildFreeRaidState({
    dateKey: '2026-12-27',
    now: jst(now),
    userId: 'me',
    config: CONFIG,
    exercises: KEYS,
    posts,
    usersMap: {
      me: { userName: '自分' },
      other: { userName: 'ほか', lastActiveDateKey: '2026-12-01' },
      today: { email: 'secret@example.com', lastActiveDateKey: '2026-12-27' },
    },
  });

describe('期間', () => {
  it('12/26〜1/4 の10日間', () => {
    const keys = freeRaidDateKeys();
    expect(keys).toHaveLength(10);
    expect([keys[0], keys[9]]).toEqual(['2026-12-26', '2027-01-04']);
    expect(isFreeRaidDay('2026-12-25')).toBe(false);
    expect(isFreeRaidDay('2026-12-26')).toBe(true);
    expect(isFreeRaidDay('2027-01-04')).toBe(true);
    expect(isFreeRaidDay('2027-01-05')).toBe(false);
  });

  it('初日は朝7:00から、最終日は24:00まで', () => {
    expect(isFreeRaidOpen(jst('2026-12-26T06:59:59'))).toBe(false);
    expect(isFreeRaidOpen(jst('2026-12-26T07:00:00'))).toBe(true);
    expect(isFreeRaidOpen(jst('2026-12-27T00:00:00'))).toBe(true);
    expect(isFreeRaidOpen(jst('2027-01-04T23:59:59'))).toBe(true);
    expect(isFreeRaidOpen(jst('2027-01-05T00:00:00'))).toBe(false);
  });

  it('旧版 app.js の案内と期間が一致する', () => {
    expect(legacyApp).toContain(
      `const FREE_RAID_START_DATE_KEY = '${FREE_RAID_START_DATE_KEY}'`,
    );
    expect(legacyApp).toContain(
      `const FREE_RAID_START_HOUR = ${FREE_RAID_START_HOUR};`,
    );
    expect(legacyApp).toContain(
      `const FREE_RAID_END_DATE_KEY = '${FREE_RAID_END_DATE_KEY}'`,
    );
  });
});

describe('種目の引き当て', () => {
  it('完全一致だけを使い、レイド用を優先する（かっこの全角半角は区別しない）', () => {
    expect(KEYS).toEqual({ pushup: 'p', dips: 'd', pullup: 'c', kneeroll: 'k', squat: 's' });
  });
  it('指定した種目を優先し、無い種目の指定は無視する。タイムアタックは使わない', () => {
    const r = resolveFreeRaidExercises(
      { p2: ex('プッシュアップ'), px: ex('ダイヤモンド'), k: ex('膝コロ', true) },
      { ...CONFIG, exercises: { pushup: 'px', dips: 'gone' } },
    );
    expect(r).toEqual({ pushup: 'px' });
  });
});

describe('ポイント', () => {
  const [pushup, dips, pullup] = FREE_RAID_SLOTS;
  it('種目倍率 × 個人倍率。設定が無い人・種目は 1.0', () => {
    const day1 = jst('2026-12-26T12:00:00').getTime();
    expect(pointsPerRep(CONFIG, 'me', pushup, day1)).toBe(1.6);
    expect(pointsPerRep(CONFIG, 'me', dips, day1)).toBe(3);
    expect(pointsPerRep(CONFIG, 'me', pullup, day1)).toBe(3);
    expect(pointsPerRep(CONFIG, 'other', dips, day1)).toBe(2.5);
  });
  it('表示', () => {
    expect(formatRate(2.25)).toBe('2.25');
    expect(formatPoints(12345.04)).toBe('12,345');
    expect(formatPoints(1234.56)).toBe('1,234.6');
  });
});

describe('buildFreeRaidState', () => {
  // CONFIG の体力は 100。12/26 の弱点は腕立て、12/27 はディップス
  it('期間中の対象種目だけを、人ごとの倍率と弱点込みで足す', () => {
    const s = build([
      post('me', 'p', 10, '2026-12-26T07:00:00'), // 16 × 1.2 = 19.2
      post('me', 'd', 10, '2026-12-27T08:00:00'), // 30 × 1.2 = 36
      post('other', 'p', 10, '2026-12-27T23:59:59'), // 20
      post('me', 'p', 99, '2026-12-25T23:59:59'), // 開始前
      post('me', 'p2', 99, '2026-12-27T08:00:00'), // 対象外の種目
    ]);
    expect(s.points).toBe(75.2);
    expect(s.todayPoints).toBe(56);
    expect([s.day, s.dayCount]).toEqual([2, 10]);
    expect(s.me).toMatchObject({ points: 55.2, todayPoints: 36, activeDays: 2 });
    expect(s.me.reps).toMatchObject({ pushup: 10, dips: 10 });
    expect(s.days.map((d) => d.points)).toEqual([19.2, 56]);
    expect(s.members.map((m) => m.userId)).toEqual(['me', 'other', 'today']);
    expect(s.activeCount).toBe(2);
  });

  it('弱点は5種目を順番に回し、自分の1回の点にも入る', () => {
    expect(freeRaidDateKeys().map((k) => weakSlotOf(k).id)).toEqual([
      'pushup', 'dips', 'pullup', 'kneeroll', 'squat',
      'pushup', 'dips', 'pullup', 'kneeroll', 'squat',
    ]);
    const s = build([]);
    expect(s.slots.map((x) => [x.slot.id, x.weak, x.rate])).toEqual([
      ['pushup', false, 1.6],
      ['dips', true, 3.6],
      ['pullup', false, 3],
      ['kneeroll', false, 2],
      ['squat', false, 1],
    ]);
  });

  it('12/26 は総攻撃のまま: 3人目が記録したら、その日の全員のダメージが 1.1 倍になる', () => {
    const two = [
      post('me', 's', 10, '2026-12-26T08:00:00'),
      post('other', 's', 10, '2026-12-26T15:00:00'),
    ];
    const run = (posts: FreeRaidPost[]) => build(posts).days[0];
    expect(run(two)).toMatchObject({ points: 20, rally: false });
    expect(run([...two, post('today', 's', 10, '2026-12-26T22:00:00')])).toMatchObject({
      points: 33,
      raiders: 3,
      rally: true,
      chained: 0,
    });
    // 次の日からは、離れた時刻に3人が記録しても増えない
    const next = build([
      post('me', 's', 10, '2026-12-27T08:00:00'),
      post('other', 's', 10, '2026-12-27T15:00:00'),
      post('today', 's', 10, '2026-12-27T22:00:00'),
    ]);
    expect(next.today).toMatchObject({ points: 30, raiders: 3, rally: false, chained: 0 });
  });

  it('超回復: 1時間に10ずつ戻り、最大体力は超えない', () => {
    const posts = [post('other', 's', 50, '2026-12-27T08:00:00')];
    expect(build(posts, '2026-12-27T08:00:00').remaining).toBe(50);
    expect(build(posts, '2026-12-27T10:30:00').remaining).toBe(75);
    expect(build(posts, '2026-12-27T23:00:00').remaining).toBe(100);
    // 与えたダメージの合計は減らない
    expect(build(posts, '2026-12-27T23:00:00').points).toBe(50);
    // 満タンのあいだの時間は、次の攻撃に持ち越さない
    const later = [...posts, post('other', 's', 30, '2026-12-27T22:00:00')];
    expect(build(later, '2026-12-27T23:00:00').remaining).toBe(80);
  });

  it('超回復の速さは途中から変えられ、変える前の計算は変わらない', () => {
    const at = (regen: FreeRaidConfig['regen'], now: string) =>
      buildFreeRaidState({
        dateKey: '2026-12-27',
        now: jst(now),
        userId: 'me',
        config: { ...CONFIG, regen },
        exercises: KEYS,
        posts: [post('other', 's', 80, '2026-12-27T08:00:00')],
        usersMap: {},
      });
    const faster = [{ from: jst('2026-12-27T12:00:00').getTime(), perHour: 20 }];
    // 設定が無いあいだは 1時間に 5
    expect(at([], '2026-12-27T12:00:00').remaining).toBe(40);
    expect(at(faster, '2026-12-27T12:00:00').remaining).toBe(40);
    // 4時間 × 5 ＋ 2時間 × 20
    const s = at(faster, '2026-12-27T14:00:00');
    expect(s.remaining).toBe(80);
    // 開いたままの画面でも、替わる時刻をまたいで同じ値になる
    const before = at(faster, '2026-12-27T11:00:00');
    expect(freeRaidHpAt(before, jst('2026-12-27T14:00:00').getTime())).toBe(80);
    expect(regenPerHourAt(s.regen, jst('2026-12-27T11:59:59').getTime())).toBe(5);
    expect(regenPerHourAt(s.regen, jst('2026-12-27T12:00:00').getTime())).toBe(20);
  });

  it('倒したら超回復は止まり、とどめの人と時刻が残る', () => {
    const s = build(
      [
        post('other', 's', 60, '2026-12-27T08:00:00'),
        post('me', 'c', 20, '2026-12-27T09:00:00'), // 60 ≥ 50
        post('other', 's', 5, '2026-12-27T10:00:00'),
      ],
      '2026-12-27T20:00:00',
    );
    expect([s.cleared, s.remaining, s.finisher]).toEqual([true, 0, '自分']);
    expect(s.clearedAt?.getTime()).toBe(jst('2026-12-27T09:00:00').getTime());
    expect(s.points).toBe(125);
    expect(freeRaidHpAt(s, Date.now())).toBe(0);
  });

  it('攻撃の合間に戻ったごくわずかな体力は、討伐の判定で切り捨てる', () => {
    const s = build(
      [
        post('other', 's', 50, '2026-12-27T08:00:00'),
        post('other', 's', 50, '2026-12-27T08:00:01'), // 1秒で 0.003 戻る
      ],
      '2026-12-27T09:00:00',
    );
    expect([s.cleared, s.remaining]).toEqual([true, 0]);
  });

  it('戦闘記録は新しい順で、同時に投稿したセットは1回にまとめる', () => {
    const s = build([
      post('me', 's', 10, '2026-12-27T08:00:00'),
      post('me', 's', 15, '2026-12-27T08:00:00'),
      post('other', 'd', 2, '2026-12-27T09:00:00'),
    ]);
    expect(s.attacks.map((a) => [a.userName, a.reps, a.points, a.weak])).toEqual([
      ['ほか', 2, 6, true],
      ['自分', 25, 25, false],
    ]);
  });

  it('名前が無い人のメールアドレスは出さない', () => {
    const s = build([]);
    expect(s.members.find((m) => m.userId === 'today')?.userName).toBe('名無しさん');
  });
});

describe('リキャスト', () => {
  const at = (posts: FreeRaidPost[], now: string, from: string | null = '2026-12-26T07:00:00') =>
    buildFreeRaidState({
      dateKey: '2026-12-27',
      now: jst(now),
      userId: 'me',
      config: {
        ...defaultFreeRaidConfig(),
        recastFrom: from ? jst(from).getTime() : null,
      },
      exercises: KEYS,
      posts,
      usersMap: {},
    });
  const squat = (s: ReturnType<typeof at>) => s.slots.find((x) => x.slot.id === 'squat')!;

  it('100ptぶんで0.1下がり、0.7で止まる。分けてもまとめても同じ', () => {
    expect(applyRecast(0, 100).factor).toBeCloseTo(0.95);
    expect(applyRecast(0, 100).down).toBeCloseTo(0.1);
    expect(applyRecast(0, 500).factor).toBeCloseTo((300 * 0.85 + 200 * 0.7) / 500);
    expect(applyRecast(0, 500).down).toBeCloseTo(0.3);
    const once = applyRecast(0, 340);
    const a = applyRecast(0, 120);
    const b = applyRecast(a.down, 220);
    expect(a.factor * 120 + b.factor * 220).toBeCloseTo(once.factor * 340);
    expect(b.down).toBeCloseTo(once.down);
  });
  it('4時間で0.1戻り、ほかの種目と、ほかの人には影響しない', () => {
    const posts = [post('me', 's', 200, '2026-12-27T08:00:00')];
    const now = at(posts, '2026-12-27T08:00:00');
    expect(now.points).toBeCloseTo(180);
    expect(squat(now).recast).toBeCloseTo(0.8);
    expect(squat(now).recastDoneAt).toBe(jst('2026-12-27T16:00:00').getTime());
    expect(squat(at(posts, '2026-12-27T12:00:00')).recast).toBeCloseTo(0.9);
    expect(squat(at(posts, '2026-12-27T16:00:00')).recast).toBe(1);
    const both = at(
      [
        ...posts,
        post('me', 'c', 10, '2026-12-27T08:00:00'),
        post('other', 's', 100, '2026-12-27T08:00:00'),
      ],
      '2026-12-27T08:00:00',
    );
    expect(both.points).toBeCloseTo(180 + 30 * 0.985 + 95);
  });
  it('画面で見せた点と、投稿したあとに入る点が同じ', () => {
    const posts = [post('me', 's', 120, '2026-12-27T08:00:00')];
    const before = at(posts, '2026-12-27T10:00:00');
    const shown = attackPoints(before, squat(before), 90);
    const after = at([...posts, post('me', 's', 90, '2026-12-27T10:00:00')], '2026-12-27T10:00:00');
    expect(after.points - before.points).toBeCloseTo(shown, 1);
  });
  it('始める時刻より前の投稿の点は変わらず、数えもしない', () => {
    const posts = [post('me', 's', 200, '2026-12-27T08:00:00')];
    expect(at(posts, '2026-12-27T09:00:00', null).points).toBe(200);
    const later = at(posts, '2026-12-27T13:00:00', '2026-12-27T12:00:00');
    expect([later.points, squat(later).recast, later.recastOn]).toEqual([200, 1, true]);
  });
  it('本番の設定: 12/26 9:30 より前の攻撃の点と体力は、入れる前と同じ', () => {
    const run = (config: FreeRaidConfig, posts: FreeRaidPost[], now: string) =>
      buildFreeRaidState({
        dateKey: '2026-12-26',
        now: jst(now),
        userId: 'me',
        config,
        exercises: KEYS,
        posts,
        usersMap: {},
      });
    const live = defaultFreeRaidConfig();
    const off = { ...live, recastFrom: null };
    const morning = [
      post('me', 'p', 150, '2026-12-26T07:05:00'),
      post('other', 's', 300, '2026-12-26T08:30:00'),
      post('me', 'p', 100, '2026-12-26T09:29:59'),
    ];
    const a = run(live, morning, '2026-12-26T09:29:59');
    const b = run(off, morning, '2026-12-26T09:29:59');
    expect(a).toEqual(b);
    expect(a.recastOn).toBe(false);
    // 9:30 を過ぎても朝の点はそのまま。朝の回数は下がりに数えない
    const later = [...morning, post('me', 'p', 50, '2026-12-26T09:30:00')];
    const c = run(live, later, '2026-12-26T09:30:00');
    expect(c.recastOn).toBe(true);
    expect(c.points - a.points).toBeCloseTo(50 * 2 * 1.2 * 0.95);
  });
});

describe('連鎖攻撃', () => {
  const day = '2026-12-27T';
  const three = [
    post('me', 's', 100, `${day}08:00:00`),
    post('other', 's', 100, `${day}08:30:00`),
    post('today', 's', 100, `${day}09:00:00`),
  ];

  it('1時間のうちに3人が攻撃すると、先の人のぶんも含めて 1.1 倍になる', () => {
    expect(build(three.slice(0, 2)).points).toBe(200);
    const s = build(three);
    expect(s.points).toBe(330);
    expect(s.today).toMatchObject({ chained: 3, rally: false });
    expect(s.attacks.every((a) => a.chain)).toBe(true);
    // 1秒でも過ぎたら、つながらない
    expect(build([...three.slice(0, 2), post('today', 's', 100, `${day}09:00:01`)]).points).toBe(300);
  });
  it('同じ人が何回攻撃しても人数は増えない。離れた時刻の攻撃は増えない', () => {
    expect(build([...three.slice(0, 2), post('me', 's', 100, `${day}08:40:00`)]).points).toBe(300);
    const s = build([...three, post('me', 's', 100, `${day}15:00:00`)]);
    expect(s.points).toBe(430);
    expect(s.attacks.map((a) => a.chain)).toEqual([false, true, true, true]);
  });
  it('1時間の中に3人いることが条件で、2人だけ続いても増えない。日付をまたいでもつながる', () => {
    const at = (t: string) => jst(t).getTime();
    const marks = chainTimes(
      [
        ['a', '08:00'], ['b', '08:40'], ['c', '08:50'], ['a', '09:45'], ['b', '10:30'],
      ].map(([userId, t]) => ({ userId, at: at(`${day}${t}:00`) })),
      60,
    );
    // 09:45 から1時間さかのぼっても c と a しかいないので、09:45 と 10:30 は連鎖しない
    // 先の2人は、3人目がそろった 8:50 に連鎖になる
    const third = at(`${day}08:50:00`);
    expect(marks).toEqual([third, third, third, null, null]);
    const over = build(
      [
        post('me', 's', 10, '2026-12-27T23:40:00'),
        post('other', 's', 10, '2026-12-27T23:50:00'),
        post('today', 's', 10, '2026-12-28T00:10:00'),
      ],
      '2026-12-28T00:10:00',
    );
    expect(over.points).toBe(33);
    // 総攻撃の日の投稿は、次の日の連鎖の人数に数えない
    const first = build([
      post('me', 's', 10, '2026-12-26T23:40:00'),
      post('other', 's', 10, '2026-12-26T23:50:00'),
      post('today', 's', 10, '2026-12-27T00:10:00'),
    ]);
    expect(first.points).toBe(30);
  });
  it('画面で見せた点と、先の人の増えるぶんを足すと、投稿したあとの合計と同じ', () => {
    const others = [
      post('other', 's', 10, `${day}08:30:00`),
      post('today', 'c', 2, `${day}09:00:00`),
    ];
    const now = `${day}09:10:00`;
    const before = build(others, now);
    const chain = freeRaidChainAt(before, before.asOf)!;
    expect(chain).toMatchObject({ raiders: 2, on: false, mine: true, need: 1 });
    expect(chain.until).toBe(jst(`${day}09:30:00`).getTime());
    const shown = attackPoints(before, before.slots[4], 20);
    expect(shown).toBe(22);
    const after = build([...others, post('me', 's', 20, now)], now);
    expect(after.points - before.points).toBeCloseTo(shown + chain.extra);
    const joined = freeRaidChainAt(after, after.asOf)!;
    expect(joined).toMatchObject({ raiders: 3, on: true, mine: true, need: 0, extra: 0 });
    // 時間が過ぎると、1人ずつ外れて消える
    const later = (t: string) => freeRaidChainAt(after, jst(`${day}${t}`).getTime());
    expect(later('09:40:00')).toMatchObject({ raiders: 2, on: false, mine: false });
    expect(attackPoints(after, after.slots[4], 50, jst(`${day}09:40:00`).getTime())).toBe(50);
    expect(later('10:10:01')).toMatchObject({ raiders: 0, need: 3, mine: false, until: null });
  });
  it('日の途中で替えても、それまでに付いた点は変わらず、あとの人も総攻撃に数えない', () => {
    const run = (posts: FreeRaidPost[], now: string, from: string) =>
      buildFreeRaidState({
        dateKey: '2026-12-27',
        now: jst(now),
        userId: 'me',
        config: { ...CONFIG, goal: 10000, chainFrom: jst(from).getTime() },
        exercises: KEYS,
        posts,
        usersMap: {},
      });
    const at = `${day}10:00:00`;
    const never = '2027-01-05T00:00:00';
    // 替える前に3人そろっていた日・2人だった日のどちらも、替えた時刻の点は前のルールと同じ
    [three, three.slice(0, 2)].forEach((posts) => {
      const old = run(posts, at, never);
      const now = run(posts, at, at);
      expect([now.points, now.remaining]).toEqual([old.points, old.remaining]);
      expect([old.chainOn, now.chainOn]).toEqual([false, true]);
      // 替わったあとの1回の点に、総攻撃の倍率は残らない
      expect(now.slots[4].rate).toBe(1);
      expect(attackPoints(now, now.slots[4], 10)).toBe(10);
    });
    // 2人だった日に、替えたあと3人目が攻撃しても、前の2人の点は動かない
    const later = run([...three.slice(0, 2), post('today', 's', 100, `${day}10:10:00`)], `${day}10:10:00`, at);
    expect(later.points).toBe(300);
    expect(later.today).toMatchObject({ raiders: 3, rally: false, chained: 0 });
    // 替えたあとの3人は連鎖になり、総攻撃の日の点に足される
    const more = ['me', 'other', 'today'].map((u, i) => post(u, 's', 10, `${day}10:${i + 1}0:00`));
    const both = run([...three, ...more], `${day}11:00:00`, at);
    expect(both.points).toBe(330 + 33);
    expect(both.today).toMatchObject({ rally: true, chained: 3 });
  });
  it('自分がもう数に入っているときは、自分の攻撃だけでは連鎖しない', () => {
    const s = build(
      [post('me', 's', 10, `${day}08:00:00`), post('other', 's', 10, `${day}08:10:00`)],
      `${day}08:20:00`,
    );
    expect(freeRaidChainAt(s, s.asOf)).toMatchObject({ on: false, mine: false, need: 1 });
    expect(attackPoints(s, s.slots[4], 10)).toBe(10);
  });
});

describe('みんなの貢献の色分け', () => {
  const tenths = (n: number) => Math.round(n * 10);
  const sumOf = (m: { slotPoints: Record<string, number> }) =>
    Object.values(m.slotPoints).reduce((t, v) => t + tenths(v), 0);

  it('種目ごとのポイントを足すと、右に出す合計と同じになる', () => {
    // 端数が出やすいよう、個人倍率・弱点・連鎖攻撃・リキャストをまとめて掛ける
    const state = buildFreeRaidState({
      dateKey: '2026-12-27',
      now: jst('2026-12-27T23:00:00'),
      userId: 'me',
      config: { ...defaultFreeRaidConfig(), personal: { me: { pushup: 0.8, dips: 1.15 } } },
      exercises: KEYS,
      posts: ['p', 'd', 'c', 'k', 's'].flatMap((k, i) => [
        post('me', k, 7 + i * 13, `2026-12-26T1${i}:00:00`),
        post('me', k, 31 - i * 4, `2026-12-27T1${i}:07:00`),
        post('other', k, 3 + i, `2026-12-27T1${i}:20:00`),
        post('today', k, 1 + i * 2, `2026-12-27T1${i}:30:00`),
      ]),
      usersMap: {},
    });
    expect(state.members.length).toBe(3);
    state.members.forEach((m) => {
      expect(formatPoints(sumOf(m) / 10)).toBe(formatPoints(m.points));
      Object.values(m.slotPoints).forEach((v) => expect(v > 0).toBe(true));
    });
  });
  it('四捨五入でずれるぶんは、余りの大きい種目に配る。やっていない種目は 0 のまま', () => {
    const zero = { pushup: 0, dips: 0, pullup: 0, kneeroll: 0, squat: 0 };
    expect(splitPoints({ ...zero, pushup: 1.04, dips: 1.04, squat: 1.04 }, 3.12)).toEqual({
      ...zero,
      pushup: 1.1,
      dips: 1,
      squat: 1,
    });
    expect(splitPoints({ ...zero, pullup: 283.8 }, 283.8)).toEqual({ ...zero, pullup: 283.8 });
    expect(splitPoints(zero, 0)).toEqual(zero);
  });
});

describe('ステータスの画面', () => {
  // 初日の弱点は腕立て(p)、2日目はディップス(d)。1時間に10ずつ戻る
  it('体力の推移: 攻撃は縦に落ち、満タンになった時刻で折れ、日ごとの増減になる', () => {
    const s = build(
      [
        post('other', 's', 30, '2026-12-26T10:00:00'),
        post('other', 's', 50, '2026-12-26T23:00:00'),
      ],
      '2026-12-27T01:00:00',
    );
    const at = (t: string) => jst(t).getTime();
    expect(s.hpLog).toEqual([
      { at: at('2026-12-26T07:00:00'), hp: 100 },
      { at: at('2026-12-26T10:00:00'), hp: 100 },
      { at: at('2026-12-26T10:00:00'), hp: 70 },
      { at: at('2026-12-26T13:00:00'), hp: 100 },
      { at: at('2026-12-26T23:00:00'), hp: 100 },
      { at: at('2026-12-26T23:00:00'), hp: 50 },
      { at: at('2026-12-27T00:00:00'), hp: 60 },
      { at: at('2026-12-27T01:00:00'), hp: 70 },
    ]);
    expect(s.hpDays).toEqual([
      { dateKey: '2026-12-26', damage: 80, healed: 40, hp: 60 },
      { dateKey: '2026-12-27', damage: 0, healed: 10, hp: 70 },
    ]);
    expect(s.remaining).toBe(70);
  });
  it('倒したあとの推移は0で止まる', () => {
    const s = build([
      post('other', 's', 500, '2026-12-26T10:00:00'),
      post('other', 's', 10, '2026-12-27T10:00:00'),
    ]);
    expect(s.hpLog[s.hpLog.length - 1]).toEqual({
      at: jst('2026-12-26T10:00:00').getTime(),
      hp: 0,
    });
    expect(s.hpDays.map((d) => [d.damage, d.hp])).toEqual([
      [100, 0],
      [0, 0],
    ]);
  });
  it('コインは記録した日に1枚、その日に3種目以上やれば1枚追加。弱点では増えない', () => {
    const coinsOf = (...posts: FreeRaidPost[]) => build(posts).coins;
    // 26日の弱点の腕立てだけなら1枚。同じ種目は何度やっても1種目
    const day1 = [
      post('me', 'p', 5, '2026-12-26T10:00:00'),
      post('me', 'p', 5, '2026-12-26T11:00:00'),
    ];
    expect(coinsOf(...day1)).toMatchObject({ total: 1, todayKinds: 0, todayDone: false });
    // 日をまたいだ種目や、ほかの人の種目は足さない
    const day2 = [
      ...day1,
      post('me', 's', 5, '2026-12-27T08:00:00'),
      post('me', 'd', 5, '2026-12-27T08:10:00'),
      post('other', 'c', 5, '2026-12-27T08:20:00'),
    ];
    expect(coinsOf(...day2)).toMatchObject({ total: 2, todayKinds: 2, kindsDone: false });
    const third = post('me', 'p', 1, '2026-12-27T09:00:00');
    expect(coinsOf(...day2, third)).toMatchObject({ total: 3, todayKinds: 3, kindsDone: true });
    // 4種目目でも、追加は1日1枚まで
    const fourth = post('me', 'c', 1, '2026-12-27T09:10:00');
    expect(coinsOf(...day2, third, fourth)).toMatchObject({ total: 3, todayKinds: 4 });
    expect(coinsOf().total).toBe(0);
  });
  it('ログインボーナスは1日1枚。同じ日が重なっても、期間の外の日が混ざっても増えない', () => {
    const coinsOf = (freeRaidLogins?: string[]) =>
      buildFreeRaidState({
        dateKey: '2026-12-27',
        now: jst('2026-12-27T12:00:00'),
        userId: 'me',
        config: CONFIG,
        exercises: KEYS,
        posts: [post('me', 's', 5, '2026-12-26T10:00:00')],
        usersMap: { me: { freeRaidLogins } },
      }).coins;
    expect(coinsOf()).toMatchObject({ total: 1, loginDone: false });
    expect(coinsOf(['2026-12-26'])).toMatchObject({ total: 2, loginDone: false });
    expect(
      coinsOf(['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-27', '2026-12-28']),
    ).toMatchObject({
      total: 3,
      loginDone: true,
      loginDays: ['2026-12-26', '2026-12-27'],
    });
  });
  it('ガチャ解禁記念の10枚は、12/28に開いた人だけに1回', () => {
    const earned = (dateKey: string, freeRaidLogins: string[]) =>
      buildFreeRaidState({
        dateKey,
        now: jst(`${dateKey}T12:00:00`),
        userId: 'me',
        config: CONFIG,
        exercises: KEYS,
        posts: [],
        usersMap: { me: { freeRaidLogins } },
      }).coins.earned;
    expect(earned('2026-12-28', [])).toBe(0);
    expect(earned('2026-12-28', ['2026-12-28', '2026-12-28'])).toBe(11);
    expect(earned('2026-12-29', ['2026-12-28', '2026-12-29'])).toBe(12);
    expect(earned('2026-12-29', ['2026-12-27', '2026-12-29'])).toBe(2);
  });
  it('懸垂は12/28から1回4pt。それより前に付いた点は変わらない', () => {
    const stateAt = (now: string, ...posts: FreeRaidPost[]) =>
      buildFreeRaidState({
        dateKey: now.slice(0, 10),
        now: jst(now),
        userId: 'other',
        config: CONFIG,
        exercises: KEYS,
        posts,
        usersMap: { other: {} },
      });
    const before = post('other', 'c', 10, '2026-12-27T23:59:00');
    expect(stateAt('2026-12-27T23:59:30', before).points).toBe(30);
    expect(stateAt('2026-12-29T12:00:00', before).points).toBe(30);
    // 12/28 は弱点なので 4 × 1.2
    const noon = '2026-12-28T12:00:00';
    expect(stateAt(noon, post('other', 'c', 10, noon)).points).toBe(48);
    const next = '2026-12-29T12:00:00';
    expect(stateAt(next, post('other', 'c', 10, next)).points).toBe(40);
    // 前の日から開いたままの画面でも、日付が変わったら4ptで出る
    const open = stateAt('2026-12-27T23:59:00');
    const pullup = open.slots[2];
    expect(attackPoints(open, pullup, 10)).toBe(30);
    expect(attackPoints(open, pullup, 10, jst('2026-12-28T00:00:00').getTime())).toBe(40);
  });
  it('みんなのパワーは個人倍率。設定が無い人は1.0', () => {
    const s = build([]);
    const power = (id: string) => s.members.find((m) => m.userId === id)?.power;
    expect(power('me')).toMatchObject({ pushup: 0.8, dips: 1.2, squat: 1 });
    expect(power('today')).toMatchObject({ pushup: 1, squat: 1 });
  });
});

describe('初日の朝7:00まで', () => {
  const day1 = (posts: FreeRaidPost[], now: string) =>
    buildFreeRaidState({
      dateKey: '2026-12-26',
      now: jst(now),
      userId: 'me',
      config: CONFIG,
      exercises: KEYS,
      posts,
      usersMap: { me: { userName: '自分' } },
    });
  it('7:00 までは満タンのまま待つ', () => {
    const s = day1([], '2026-12-26T06:59:59');
    expect([s.waiting, s.remaining, s.today.weak.id]).toEqual([true, 100, 'pushup']);
    expect(freeRaidHpAt(s, jst('2026-12-26T06:59:59').getTime())).toBe(100);
  });
  it('7:00 より前の投稿は点に入らず、超回復は 7:00 以降のぶんだけ', () => {
    const s = day1(
      [
        post('me', 's', 50, '2026-12-26T06:59:59'),
        post('me', 's', 50, '2026-12-26T07:00:00'),
      ],
      '2026-12-26T09:00:00',
    );
    expect([s.waiting, s.points, s.remaining]).toEqual([false, 50, 70]);
  });
});

describe('画面用の計算', () => {
  it('開いたままでも体力が戻って見える', () => {
    const s = build([post('other', 's', 50, '2026-12-27T08:00:00')], '2026-12-27T08:00:00');
    expect(freeRaidHpAt(s, s.asOf + 30 * 60 * 1000)).toBe(55);
    expect(freeRaidHpAt(s, s.asOf + 99 * 60 * 60 * 1000)).toBe(100);
  });
  it('ボスは体力が減るほど次の姿になり、0で討伐後になる', () => {
    expect([100, 81, 80, 60, 40, 20, 0.1, 0].map((hp) => bossForm(hp, 100))).toEqual([
      1, 1, 2, 3, 4, 5, 5, 0,
    ]);
  });
});

describe('sanitizeFreeRaidConfig', () => {
  it('壊れた値は落として既定に戻す', () => {
    expect(sanitizeFreeRaidConfig(null)).toEqual(defaultFreeRaidConfig());
    expect(
      sanitizeFreeRaidConfig({
        goal: 'x',
        regen: [
          { from: '2026-12-31T00:00:00+09:00', perHour: 15 },
          { from: 'いつか', perHour: 3 },
          { from: '2026-12-26T07:00:00+09:00', perHour: 5 },
          { from: '2027-01-01T00:00:00+09:00', perHour: -1 },
        ],
        exercises: { pushup: 'p', dips: 3, other: 'z' },
        personal: { u: { pushup: 0.8, dips: 9, squat: '1' }, v: null },
      }),
    ).toEqual({
      goal: 10000,
      regen: [
        { from: jst('2026-12-26T07:00:00').getTime(), perHour: 5 },
        { from: jst('2026-12-31T00:00:00').getTime(), perHour: 15 },
      ],
      exercises: { pushup: 'p' },
      personal: { u: { pushup: 0.8 }, v: {} },
      recastFrom: defaultFreeRaidConfig().recastFrom,
      chainFrom: defaultFreeRaidConfig().chainFrom,
      stageFrom: defaultFreeRaidConfig().stageFrom,
      secondFrom: defaultFreeRaidConfig().secondFrom,
      thirdFrom: defaultFreeRaidConfig().thirdFrom,
      surgeFrom: defaultFreeRaidConfig().surgeFrom,
      finalSurgeFrom: defaultFreeRaidConfig().finalSurgeFrom,
      chainMinutes: 180,
    });
  });
});
