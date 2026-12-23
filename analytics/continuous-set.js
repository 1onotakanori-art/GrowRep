// 連続種目のセット集計。「連続種目」タグの種目が週に2つ以上あるとき、その種目だけを
// 通しでやった1周（セット）で採点する。仕様の説明は web/src/lib/continuous-set.ts。
// ⚠️ app.js / analytics/continuous-set.js / web/src/lib/continuous-set.ts は同じ処理。直すときは3つとも直す。
const CONTINUOUS_TAG = '連続種目';
const CONTINUOUS_MIN_KEYS = 2;
const CONTINUOUS_WINDOW_MS = 10 * 60 * 1000;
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

function adoptContinuousSets(records, posts, exerciseKeys, continuousKeys, isBarbarian, sumScores) {
    const base = {};
    if (continuousKeys.length === 0) return base;

    const best = {};
    exerciseKeys.forEach(key => {
        Object.values(records).forEach(rec => {
            const v = rec.exercises[key];
            if (!(v > 0)) return;
            if (best[key] === undefined || (isBarbarian(key) ? v < best[key] : v > best[key])) best[key] = v;
        });
    });
    continuousKeys.forEach(key => {
        if (best[key] !== undefined) base[key] = best[key];
    });
    const pct = (key, v) => {
        if (!(v > 0) || !best[key]) return 0;
        return (isBarbarian(key) ? best[key] / v : v / best[key]) * 100;
    };

    const groups = groupSetPosts(posts, continuousKeys);
    Object.entries(records).forEach(([userId, rec]) => {
        let pick = -1;
        let pickSum = 0;
        const sets = groups.filter(g => g.userId === userId).map(g => {
            const values = {};
            g.items.forEach(p => { values[p.exerciseType] = p.value; });
            return { at: g.at, values, score: 0, adopted: false };
        });
        sets.forEach((s, i) => {
            const pcts = exerciseKeys.map(k => pct(k, continuousKeys.includes(k) ? s.values[k] : rec.exercises[k]));
            const sum = pcts.reduce((a, b) => a + b, 0);
            s.score = sumScores(pcts);
            const lead = pick < 0 ? 1 : s.score - sets[pick].score;
            // 合計が同じなら全種目の%の和、それも同じなら先に出したセット
            if (lead > 1e-6 || (lead > -1e-6 && sum > pickSum + 1e-6)) {
                pick = i;
                pickSum = sum;
            }
        });
        continuousKeys.forEach(k => { delete rec.exercises[k]; });
        if (pick >= 0) {
            sets[pick].adopted = true;
            Object.assign(rec.exercises, sets[pick].values);
        }
        rec.sets = sets;
    });
    return base;
}

export { CONTINUOUS_TAG, continuousKeysOf, groupSetPosts, adoptContinuousSets };
