// 連続種目のセット集計。「連続種目」タグの種目が週に2つ以上あるとき、その種目だけを
// 通しでやった1周（セット）で採点する。仕様の説明は web/src/lib/continuous-set.ts。
// ⚠️ app.js / analytics/continuous-set.js / web/src/lib/continuous-set.ts は同じ処理。直すときは3つとも直す。
const CONTINUOUS_TAG = '連続種目';
const CONTINUOUS_MIN_KEYS = 2;
const CONTINUOUS_WINDOW_MS = 10 * 60 * 1000;
const CONTINUOUS_ADOPT_MAX_ROUNDS = 20;
const CONTINUOUS_SINCE_MS = Date.UTC(2026, 11, 20, 8, 0, 0); // この週より前は従来の集計のまま

function continuousKeysOf(exerciseKeys, tagsOf, weekStartMs, saved) {
    if (Array.isArray(saved)) return exerciseKeys.filter(k => saved.includes(k));
    if (!(weekStartMs >= CONTINUOUS_SINCE_MS - 60 * 1000)) return [];
    const keys = exerciseKeys.filter(k => (tagsOf(k) || []).includes(CONTINUOUS_TAG));
    return keys.length >= CONTINUOUS_MIN_KEYS ? keys : [];
}

function groupSetPosts(posts, keys) {
    const sorted = posts
        .filter(p => keys.includes(p.exerciseType) && p.value > 0)
        .sort((a, b) => a.at - b.at);
    const groups = [];
    const byId = {};
    const open = {};
    sorted.forEach(p => {
        const id = p.setId ? `${p.userId}/${p.setId}` : null;
        let g = id ? byId[id] : open[p.userId];
        if (g && !id && (p.at - g.at > CONTINUOUS_WINDOW_MS ||
            g.items.some(x => x.exerciseType === p.exerciseType))) {
            g = null;
        }
        if (!g) {
            g = { userId: p.userId, at: p.at, items: [] };
            groups.push(g);
            if (id) byId[id] = g;
            else open[p.userId] = g;
        }
        g.items.push(p);
    });
    return groups;
}

// 採用セットは100%の基準で決まり、基準は採用セットの記録で決まるので、変わらなくなるまで交互に決め直す。
// 採用されなかったセットの記録は、だれの得点にも影響しない。
function adoptContinuousSets(records, posts, exerciseKeys, continuousKeys, isBarbarian, sumScores) {
    if (continuousKeys.length === 0) return;

    const best = {};
    const setBest = (key, values) => {
        const vals = values.filter(v => v > 0);
        best[key] = vals.length === 0 ? undefined : isBarbarian(key) ? Math.min(...vals) : Math.max(...vals);
    };
    // 基準を超える記録は100%で数える（採用されればその記録が基準になるため）
    const pct = (key, v) => {
        if (!(v > 0)) return 0;
        const b = best[key];
        if (b === undefined) return 100;
        return Math.min(1, isBarbarian(key) ? b / v : v / b) * 100;
    };

    const groups = groupSetPosts(posts, continuousKeys);
    const players = Object.entries(records).map(([userId, rec]) => ({
        rec,
        pick: -1,
        sets: groups.filter(g => g.userId === userId).map(g => {
            const values = {};
            g.items.forEach(p => { values[p.exerciseType] = p.value; });
            return { at: g.at, values, score: 0, adopted: false };
        })
    }));

    // いまの基準で全員のセットを採点し、採用するセットを選ぶ。だれかが変わったら true
    const choose = () => {
        let changed = false;
        players.forEach(pl => {
            let pick = -1;
            let pickSum = 0;
            pl.sets.forEach((s, i) => {
                const pcts = exerciseKeys.map(k => pct(k, continuousKeys.includes(k) ? s.values[k] : pl.rec.exercises[k]));
                const sum = pcts.reduce((a, b) => a + b, 0);
                s.score = sumScores(pcts);
                const lead = pick < 0 ? 1 : s.score - pl.sets[pick].score;
                // 合計が同じなら全種目の%の和、それも同じなら先に出したセット
                if (lead > 1e-6 || (lead > -1e-6 && sum > pickSum + 1e-6)) {
                    pick = i;
                    pickSum = sum;
                }
            });
            if (pick !== pl.pick) changed = true;
            pl.pick = pick;
        });
        return changed;
    };

    exerciseKeys.forEach(key => setBest(key, players.map(pl => pl.rec.exercises[key])));
    for (let i = 0; i < CONTINUOUS_ADOPT_MAX_ROUNDS && choose(); i++) {
        continuousKeys.forEach(key => setBest(key, players.map(pl => pl.pick < 0 ? undefined : pl.sets[pl.pick].values[key])));
    }

    players.forEach(({ rec, sets, pick }) => {
        continuousKeys.forEach(k => { delete rec.exercises[k]; });
        if (pick >= 0) {
            sets[pick].adopted = true;
            Object.assign(rec.exercises, sets[pick].values);
        }
        rec.sets = sets;
    });
}

export { CONTINUOUS_TAG, continuousKeysOf, groupSetPosts, adoptContinuousSets };
