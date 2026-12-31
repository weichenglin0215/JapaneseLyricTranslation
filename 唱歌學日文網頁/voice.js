/* 音階圖、打分數、錄音用的計算。這裡只有計算，不碰畫面。 */
window.Voice = (() => {
'use strict';
const HOP = 0.02, BASE = 33;                               // 每 0.02 秒一格；格式和 tools/pitch.py 一樣
const bytes = b64 => Uint8Array.from(atob(b64 || ''), c => c.charCodeAt(0));
const b64 = a => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
const midi = v => v > 1 ? BASE + (v - 2) / 4 : 0;          // 0＝沒有音高
const code = m => m ? Math.min(255, Math.max(2, Math.round((m - BASE) * 4) + 2)) : 0;
const med = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n % 2 ? b[n >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2; };

/* ---------- 每個字的橫條 ----------
   一個字中間換了音高，就切成幾段。每多切一段要扣 CUT 分，抖音才不會被切碎。 */
const CUT = 3, MIN = 4;
function pieces(v) {
  const n = v.length; if (n < MIN * 2) return [[0, n]];
  const s = [0], q = [0]; v.forEach((x, i) => { s.push(s[i] + x); q.push(q[i] + x * x); });
  const best = [0], from = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    for (let i = 0; i <= j - MIN; i++) {
      if (best[i] === Infinity) continue;
      const m = s[j] - s[i], c = best[i] + q[j] - q[i] - m * m / (j - i) + CUT; if (c < best[j]) { best[j] = c; from[j] = i; }
    }
  }
  const out = []; for (let j = n; j > 0; j = from[j]) out.unshift([from[j], j]);
  return out;
}
/* 很短的一段多半是滑音，不是真的換音：併到旁邊比較長的那段，音高照長的算。差不到 0.8 個半音的也併起來。 */
const SLIDE = 7;
function tidy(p, v) {
  const x = p.map(([i, k]) => [i, k, med(v.slice(i, k))]);
  for (;;) {
    let k = -1; x.forEach((q, i) => { if (x.length > 1 && q[1] - q[0] < SLIDE && (k < 0 || q[1] - q[0] < x[k][1] - x[k][0])) k = i; });
    if (k >= 0) { const l = x[k - 1], r = x[k + 1], to = !l || r && r[1] - r[0] > l[1] - l[0] ? r : l; to[0] = Math.min(to[0], x[k][0]); to[1] = Math.max(to[1], x[k][1]); x.splice(k, 1); continue; }
    k = x.findIndex((q, i) => i && Math.abs(q[2] - x[i - 1][2]) < 0.8); if (k < 0) return x;
    x.splice(k - 1, 2, [x[k - 1][0], x[k][1], med(v.slice(x[k - 1][0], x[k][1]))]);
  }
}
/* 一句裡每個字的橫條：[{a, b, notes:[{a,b,m}], ok}]，時間是整首歌的第幾秒。
   ok=false 是 AI 聽不清楚音高、或那裡沒有主唱，不計分。 */
function lineNotes(p, l, end) {
  if (!l.c || !p.length) return [];
  return l.c.map((c, j) => {
    const x = Math.max(0, Math.round((l.s + c) / HOP)), y = Math.min(p.length, Math.round((j + 1 < l.c.length ? l.s + l.c[j + 1] : end) / HOP)), runs = [];
    for (let k = x, r = null; k < y; k++) if (p[k]) { if (r && k - r[1] <= 10) r[1] = k + 1; else runs.push(r = [k, k + 1]); }
    const run = runs.find(r => r[1] - r[0] >= MIN) || runs[0];        // 中間停很久的，後面那段多半不是這個字
    if (!run) return { a: 0, b: 0, notes: [], ok: false };
    let sure = 0, any = 0; for (let k = run[0]; k < run[1]; k++) { sure += p[k] > 1; any += p[k] === 1; }
    if (sure < 3 || sure < any) return { a: run[0] * HOP, b: run[1] * HOP, notes: [], ok: false };
    const v = []; for (let k = run[0], last = 0; k < run[1]; k++) { if (p[k] > 1) last = midi(p[k]); v.push(last); }
    const first = v.find(Boolean); for (let k = 0; !v[k]; k++) v[k] = first;
    return { a: run[0] * HOP, b: run[1] * HOP, ok: true, notes: tidy(pieces(v), v).map(([i, k, m]) => ({ a: (run[0] + i) * HOP, b: (run[0] + k) * HOP, m })) };
  });
}

/* ---------- 打分數 ----------
   mine：你唱的音高，和主唱一樣每 0.02 秒一格（MIDI 音高，0＝沒聲音）。
   每個字：音高分（唱對 1、差一個半音 0.5、差更多 0）、長度分（唱的時間 ÷ 這個字的時間，最高 1）。
   音高、長度都是所有字的平均，總分＝音高 × 長度。
   早一點或晚一點唱（0.1 秒內）不扣分。
   oct：八度調整，要把你的聲音移幾個半音（0、±12、±24）。一整句只能移同一個數字，
   不可以每個字、每一格各自移，否則不管唱多高多低，都會變成離主唱很近。 */
const SLACK = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5];
const point = d => { const n = Math.round(Math.abs(d)); return n === 0 ? 1 : n === 1 ? 0.5 : 0; };
/* 這一句你比主唱高幾個八度（半音數，12 的倍數）。唱不到 0.5 秒還看不出來，回傳 null。 */
function octave(chars, mine) {
  const v = [];
  for (const c of chars) for (const n of c.notes) for (let k = Math.round(n.a / HOP); k < Math.round(n.b / HOP); k++) if (mine[k]) v.push(mine[k] - n.m);
  return v.length < 25 ? null : 12 * Math.round(med(v) / 12) || 0;
}
/* 一段橫條的音高分：看中間值。但至少要有一半的時間真的在那附近，只是滑過去的不算。 */
const hit = v => v.length && v.filter(d => Math.abs(d) < 1.5).length * 2 >= v.length ? point(med(v)) : 0;
function scoreChar(c, mine, oct) {
  let best = { pitch: 0, len: 0, all: 0 };
  const a = Math.round(c.a / HOP), b = Math.round(c.b / HOP);
  for (const h of SLACK) {
    let sung = 0; for (let k = a, gap = 9; k < b; k++) { if (mine[k + h]) { sung += gap <= 4 ? gap + 1 : 1; gap = 0; } else gap++; }     // 子音造成的小空隙不算沒唱
    if (!sung) continue;
    let pitch = 0, tot = 0;
    for (const n of c.notes) {
      const x = Math.round(n.a / HOP), y = Math.round(n.b / HOP), v = []; tot += y - x;
      for (let k = x; k < y; k++) if (mine[k + h]) v.push(mine[k + h] - oct - n.m);
      pitch += hit(v) * (y - x);
    }
    pitch /= tot; const len = Math.min(1, (sung + 1) / (b - a)), all = pitch * len;
    if (all > best.all + 1e-9 || !best.len || (best.all === 0 && pitch === 0 && len > best.len && best.pitch === 0)) best = { pitch, len, all };
  }
  return best;
}
function scoreLine(chars, mine, oct = 0) {
  const r = { n: 0, pitch: 0, len: 0, all: 0 };
  for (const c of chars) if (c.ok) { const s = scoreChar(c, mine, oct); r.n++; r.pitch += s.pitch; r.len += s.len; r.all += s.all; }
  return r;
}
/* 幾句合起來，換算成 100 分。用畫面上看到的音高、長度去乘，拿計算機算也會一樣。round 是四捨五入到整數的總分。 */
function total(list) {
  const t = { n: 0, pitch: 0, len: 0, lines: 0 };
  for (const s of list) if (s && s.n) { t.lines++; for (const k of ['n', 'pitch', 'len']) t[k] += s[k]; }
  const f = k => t.n ? Math.round(t[k] / t.n * 1000) / 10 : 0, pitch = f('pitch'), len = f('len'), x = Math.round(pitch * 10) * Math.round(len * 10);
  return { lines: t.lines, n: t.n, pitch, len, all: Math.round(x / 1000) / 10, round: Math.round(x / 10000) };
}

/* ---------- 聽出音高 ----------
   YIN：找出聲波隔多久重複一次。回傳 MIDI 音高，沒聲音或聽不出來是 0。 */
const QUIET = 0.004, LOW = 65, HIGH = 1100;
let half = new Float32Array(0), diff = new Float32Array(0);
const loud = x => { let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i]; return Math.sqrt(e / x.length); };
function hear(x, rate) {
  if (loud(x) < QUIET) return 0;
  const n = x.length >> 1, sr = rate / 2; if (half.length !== n) half = new Float32Array(n);
  for (let i = 0; i < n; i++) half[i] = (x[2 * i] + x[2 * i + 1]) / 2;
  const top = Math.min(Math.ceil(sr / LOW), n >> 1), w = n - top; if (diff.length !== top + 1) diff = new Float32Array(top + 1);
  diff[0] = 1; let run = 0;
  for (let t = 1; t <= top; t++) { let d = 0; for (let i = 0; i < w; i++) { const y = half[i] - half[i + t]; d += y * y; } run += d; diff[t] = run ? d * t / run : 1; }
  const lo = Math.max(2, Math.floor(sr / HIGH)); let t = -1;
  for (let i = lo; i < top; i++) if (diff[i] < 0.15) { while (i + 1 < top && diff[i + 1] < diff[i]) i++; t = i; break; }
  if (t < 0) { t = lo; for (let i = lo; i < top; i++) if (diff[i] < diff[t]) t = i; if (diff[t] > 0.35 || t === lo) return 0; }
  const a = diff[t - 1], b = diff[t], c = diff[t + 1], m = a + c - 2 * b, at = t + (m > 0 ? (a - c) / 2 / m : 0);
  return 69 + 12 * Math.log2(sr / at / 440);
}

/* ---------- 錄音的時間對照 ----------
   segs：[[錄音第幾秒, 那時歌曲在第幾秒, 速度（0＝暫停）], …]，跳句、暫停、換速度時才多一筆。 */
function at(segs, r) {
  let i = 0; while (i + 1 < segs.length && segs[i + 1][0] <= r) i++;
  const [a, t, v] = segs[i] || [0, 0, 0]; return { t: t + Math.max(0, r - a) * v, v: r < a ? 0 : v, i };
}
/* 錄音裡唱了哪幾句：[{i 第幾句, a 錄音開始, b 錄音結束}]，照錄音的順序。同一句唱幾次就有幾筆。 */
function takes(segs, len, lines, late = 0) {
  const runs = [];                                         // 連續唱下去的一大段（中間可以暫停）
  segs.forEach(([r, t, v], k) => {
    const e = k + 1 < segs.length ? segs[k + 1][0] : len; let g = runs[runs.length - 1];
    if (!g || Math.abs(g.t - t) > 0.4) runs.push(g = { t, from: t, p: [] });
    if (v) g.p.push([r, t, v]);
    g.t = t + (e - r) * v;
  });
  const out = [];
  for (const g of runs) {
    const when = x => { let q = null; for (const s of g.p) if (s[1] <= x + 1e-6 || !q) q = s; return q[0] + (x - q[1]) / q[2]; };
    if (g.p.length) lines.forEach((l, i) => {
      const s = Math.max(l.s, g.from), e = Math.min(l.e, g.t); if (e - s < Math.min(1, (l.e - l.s) * 0.4)) return;
      out.push({ i, a: Math.min(len, when(s) + late), b: Math.min(len, when(e) + late) });
    });
  }
  return out;
}
return { HOP, bytes, b64, midi, code, med, lineNotes, octave, scoreLine, total, loud, hear, at, takes };
})();
