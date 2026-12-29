/* 唱歌學日文：播放器主程式 */
(() => {
'use strict';
const SONGS = window.SONGS || [];
const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mmss = t => { t = Math.max(0, t || 0); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
const mmssd = t => { t = Math.round(t * 10) / 10; return Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0'); };

/* ---------- 記住設定 ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('sing.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sing.' + k, JSON.stringify(v)); } catch { /* 無痕模式存不了就算了 */ } },
  del(k) { try { localStorage.removeItem('sing.' + k); } catch { /* 同上 */ } },
};
const opt = Object.assign({ jp: 'hira', roma: 'on', zh: true, lead: 0, size: 0, split: false, view: 'full', tips: true, focus: false, sing: false,
  loop: true, rate: 1, vol: 1, follow: true, lo: true, lr: true, lz: true, song: '', part: 'all', dot: 'dot' }, store.get('opt', {}));
const save = () => store.set('opt', opt);

/* ---------- 圖示 ---------- */
const S = (p, s = 32) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const O = '<circle cx="12" cy="12" r="9.3"/>';
const I = {
  one: O + '<path d="M10.4 9l2-1.3V16.3"/>', l: O + '<path d="M16.5 12H7.5M11 8.4L7.500 12l3.500 3.600"/>', u: O + '<path d="M12 16.500V7.500M8.400 11L12 7.500l3.600 3.500"/>', r: O + '<path d="M7.500 12h9M13 8.400l3.500 3.600-3.500 3.600"/>',
  rep: '<path d="M3 12V10a4 4 0 0 1 4-4h13M17 3l3 3-3 3M21 12v2a4 4 0 0 1-4 4H4M7 21l-3-3 3-3"/>', mic: '<rect x="9" y="2.500" width="6" height="11.500" rx="3"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M9 21h6"/>',
  foc: '<circle cx="12" cy="12" r="7.500"/><circle cx="12" cy="12" r="1.200" fill="currentColor"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', gau: '<path d="M4.500 18.500a9.300 9.300 0 1 1 15 0zM12 14l4-5"/><path d="M12 5.500v1.500M6 9l1 .8M4.800 14h1.300M19.200 14h-1.300"/>',
  dot: '<circle cx="6" cy="8" r="3.4" fill="currentColor" stroke="none"/><path d="M10.500 7c2.500-3.500 6-3 8 1M16 7.500l2.700 1 .8-2.800"/><path d="M3 18.500h6M11.500 18.500h4M18 18.500h3" stroke-width="2.200"/>',
  full: '<path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5"/>', unfull: '<path d="M8 3v5H3M21 8h-5V3M16 21v-5h5M3 16h5v5"/>', play: '<path d="M7 4.500v15l12-7.500z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  vol: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>', mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>',
  loop: '<path d="M4 12a8 8 0 0 1 14-5.300L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.300L4 15M4 20v-5h5"/>', dots: '<circle cx="12" cy="5" r="1.300" fill="currentColor"/><circle cx="12" cy="12" r="1.300" fill="currentColor"/><circle cx="12" cy="19" r="1.300" fill="currentColor"/>',
};
const CAR = '<em class="car"></em>';

if (!SONGS.length) { app.innerHTML = '<p class="empty">還沒有歌曲資料。<br>請先點兩下「更新歌曲.bat」，完成後重新整理這一頁。</p>'; return; }

/* ---------- 畫面 ---------- */
const bt = (id, icon, tip, extra = '') => `<button class="bt" id="${id}" data-tip="${tip}" aria-label="${tip}">${icon}${extra}</button>`;
app.innerHTML = `
<div id="stage">
  <div class="player" id="player">
    <img class="cover" id="cover" alt="" hidden><div class="nocover" id="nocover" hidden><b></b><span></span></div>
    <div class="cap t"><div class="box zhl" data-slot="zh"></div></div>
    <div class="cap b" id="capb"></div>
    <div class="big" id="big">${S(I.play, 60)}</div>
    <div class="ctl" id="ctl">
      <div class="bar" id="bar" role="slider" tabindex="0" aria-label="播放進度" aria-valuemin="0"><div><u></u><i></i></div></div>
      <div class="row">
        <button id="pp" class="edgel" data-tip="播放／暫停（空白鍵）" aria-label="播放／暫停"></button>
        <button id="mute" data-tip="靜音" aria-label="靜音"></button><input type="range" id="vol" min="0" max="1" step="0.05" aria-label="音量">
        <span class="time" id="time">0:00 / 0:00</span><span class="sp"></span>
        <button id="rate" data-tip="播放速度" aria-label="播放速度"></button>
        <button id="loop" class="edge" data-tip="整首自動重播" aria-label="整首自動重播">${S(I.loop, 26)}</button>
      </div>
    </div>
  </div>
  <div class="sep" id="sep"></div>
  <div class="pad">
    <div class="g gl">${bt('mjp', 'あ ' + CAR, '日文顯示方式')}${bt('mro', 'abc ' + CAR, '羅馬拼音顯示方式')}${bt('mzh', '中 ' + CAR, '中文翻譯開關')}${bt('part', '<span id="pname">原曲</span>' + CAR, '選擇聲音：原曲、主唱變小聲、和聲＋音樂、只有主唱…')}</div>
    <div class="g gm">${bt('first', S(I.one), '播放第一句（↓）')}${bt('prev', S(I.l), '播放上一句（←）')}${bt('again', S(I.u), '重播目前這句（↑）')}${bt('next', S(I.r), '播放下一句（→）')}
      ${bt('rep', S(I.rep), '重複播放')}${bt('sing', S(I.mic), '練唱模式：多顯示下一句')}${bt('focus', S(I.foc), '認真模式：黑底大字')}${bt('dot', S(I.dot), '移動圓點：指出現在唱到哪個字')}</div>
    <div class="g gr">${bt('lead', S(I.gau) + CAR, '字幕提早出現')}${bt('full', S(I.full), '全螢幕')}</div>
  </div>
</div>
<div class="opt">
  <div class="pill"><button id="fm" aria-label="字幕縮小">−</button><span id="fs"></span><button id="fp" aria-label="字幕放大">＋</button></div>
  <div class="pill"><button id="tips">按鈕提示</button></div>
  <div class="pill"><button id="s0">字幕式</button><button id="s1">分離式</button></div>
  <div class="grp"><div class="pill"><button id="w0">16:9</button><button id="w1">21:9</button><button id="w2">寬螢幕</button></div>
  <div class="pill last"><button id="songs" aria-haspopup="menu"><span class="sl">歌曲：</span><span class="songname" id="sname"></span>${CAR}</button></div></div>
</div>
<div class="tabs"><button data-t="follow">歌詞跟隨</button><button data-t="lo">漢字原文</button><button data-t="lr">羅馬拼音</button><button data-t="lz">中文翻譯</button><button id="cal">校正時間</button></div>
<div class="list" id="list"></div>
<div id="calbox" hidden>
  <p class="hint">拖曳<b style="color:#ffeb3b">黃線</b>改開始時間、<b style="color:#7cc4ff">藍線</b>改結束時間，整句的字會一起移動。也可以先選一句，播放歌曲，聽到那句開口就按空白鍵，會自動跳到下一句。<span id="weak"></span></p>
  <canvas class="wave" id="wave"></canvas>
  <p class="hint two">下面是選到的這一句。拖曳<b>字</b>，改那個字開口的時間。點一下字，播放位置會跳到那裡。</p>
  <canvas class="wave chips" id="cw" aria-label="這一句每個字的時間"></canvas>
  <div class="tools ct" id="ctools"><span id="cinfo"></span><button class="b2" data-c="-0.02">−0.02 秒</button><button class="b2" data-c="0.02">＋0.02 秒</button><span class="sp"></span><button class="b2" id="creset">還原這句的字</button></div>
  <div class="tools">
    <button class="b2" id="cplay" aria-label="播放／暫停"></button><button class="b2 y" id="cmark">空白鍵：這句開始</button><button class="b2" id="ctry">試聽這句</button>
    <button class="b2" id="zo" aria-label="聲波縮小">－</button><button class="b2" id="zi" aria-label="聲波放大">＋</button>
    <span class="sp"></span><button class="b2" id="undo">復原</button><button class="b2" id="reset">還原 AI 結果</button><button class="b2 y" id="csave">儲存校正</button>
  </div>
  <div class="tb" id="tb"><table><tbody></tbody></table></div>
</div>
<dialog id="ab"><h3><span>AB 段循環設定</span><button data-x aria-label="關閉">✕</button></h3>
  <label class="sel"><b>開始 (A)</b><select id="aa"></select></label><label class="sel"><b>結束 (B)</b><select id="bb"></select></label>
  <div class="ft"><button class="p" id="abok">確定</button><button id="abclr">清除循環設定</button><button data-x>關閉</button></div></dialog>`;

const au = new Audio(); au.preload = 'auto';
const stage = $('#stage'), player = $('#player'), list = $('#list');
let song = null, L = [];                 // 目前的歌、每句 {s,e,o,k,z,a,c,ca}；c 是每個字的時間，ca 是 AI 原本算的
let cur = -1, hold = null, shown = '';   // hold：剛跳到某句時，先固定顯示那一句
let rep = null;                          // 循環 {a,b}
let cal = false, sel = 0, undo = [], dirtyT = false, dirtyC = false;     // 還沒存檔的：T 整句的時間、C 逐字的時間

/* ---------- 每句的時間 ---------- */
const st = i => Math.max(0, L[i].s - opt.lead);
const dur = () => (isFinite(au.duration) && au.duration) || song.dur;
function at(t) { let i = -1; while (i + 1 < L.length && st(i + 1) <= t + 0.01) i++; return i; }
function pre(i) { const gap = i ? L[i].s - L[i - 1].e : 1; return clamp(gap, 0.08, 0.3); }
function tail(i) { const n = i + 1 < L.length ? L[i + 1].s - L[i].e : 1; return clamp(n, 0, 0.35); }

function playLine(i) {
  i = clamp(i, 0, L.length - 1);
  if (rep && rep.a === rep.b) rep = { a: i, b: i };          // 單句重複時，循環跟著換句
  cur = i; hold = { i, until: st(i) };
  au.currentTime = Math.max(0, st(i) - pre(i));
  if (cal) pick(i, false);
  start(); draw(true); marks();
}
const start = () => { const f = sound(), p = au.play(); if (p) p.catch(e => { if (e.name !== 'AbortError' && f === sound()) toast('無法播放：' + sound()); }); };
const toggle = () => au.paused ? start() : au.pause();
function step(d) {
  const t = au.currentTime, i = cur;
  if (d < 0) playLine(i <= 0 ? 0 : (t > L[i].e + 0.5 ? i : i - 1));     // 間奏中按「上一句」＝回到剛唱完的那句
  else playLine(i + 1 >= L.length ? 0 : i + 1);
}

/* ---------- 選擇聲音 ----------
   每一種都是先做好的音檔：[按鈕上的字, 選單上的字, 歌曲資料裡的欄位] */
const PARTS = {
  all: ['原曲', '原曲', 'audio'],
  half: ['50%', '主唱（50% 音量）＋和聲＋音樂', 'half'], quarter: ['25%', '主唱（25% 音量）＋和聲＋音樂', 'quarter'],
  back: ['和聲', '和聲＋音樂（沒有主唱）', 'back'], music: ['音樂', '只有音樂', 'music'],
  voice: ['人聲', '主唱＋和聲（沒有音樂）', 'voice'], lead: ['主唱', '只有主唱', 'lead'],
};
const lost = new Set();                                    // 有登記、但實際上找不到的檔案
let wantPlay = false;
const has = p => p === 'all' || !!song[PARTS[p][2]] && !lost.has(song[PARTS[p][2]]);
const part = () => PARTS[opt.part] && has(opt.part) ? opt.part : 'all';      // 這首歌沒有分離的檔案時，就播原曲
const sound = () => song[PARTS[part()][2]];
/* 換成選好的聲音，從同一個位置接下去。 */
function swap(play) {
  const t = au.currentTime;
  wantPlay = play; au.src = enc(sound()); au.currentTime = t;
  if (play) start(); else pp();
  label();
}
function label() { $('#pname').textContent = PARTS[part()][0]; $('#part').classList.toggle('on', part() !== 'all'); }

/* ---------- 主迴圈 ---------- */
function tick() {
  if (!song) return;
  const t = au.currentTime;
  if (hold && (t >= hold.until || t < hold.until - 1.5)) hold = null;
  if (rep && !au.paused && !hold) {
    const end = L[rep.b].e + tail(rep.b);
    if (t >= end || t < st(rep.a) - 1) { playRep(); return; }
  }
  const i = hold ? hold.i : Math.min(at(t), rep && !au.paused ? rep.b : L.length);      // 循環時不會閃到下一句
  if (i !== cur) { cur = i; marks(); }
  draw(); ball(); progress();
}
function playRep() { const a = rep.a; cur = a; hold = { i: a, until: st(a) }; au.currentTime = Math.max(0, st(a) - pre(a)); start(); draw(true); marks(); }
let raf = 0;
function loopTick() { tick(); if (cal) wave(); if (!au.paused) raf = requestAnimationFrame(loopTick); }
au.addEventListener('play', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(loopTick); pp(); });
au.addEventListener('pause', () => { pp(); tick(); });
au.addEventListener('timeupdate', tick);          // 視窗切到背景時，靠這個維持循環
au.addEventListener('seeked', () => { tick(); if (cal) wave(); });
au.addEventListener('loadedmetadata', progress);
au.addEventListener('ended', () => { if (rep) playRep(); else if (opt.loop) { au.currentTime = 0; start(); } });
au.addEventListener('error', () => {
  if (!song) return;
  toast('找不到音檔：' + sound().replace('../', '') + (part() === 'all' ? '' : '。先改播原曲。'));
  if (part() !== 'all') { const go = wantPlay || !au.paused; lost.add(sound()); swap(go); }
});

/* ---------- 歌詞畫法 ---------- */
const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const tint = r => esc(r).replace(/([^aiueo]*)([aiueo]?)/gi, (m, a, b) => (a ? (/[a-z]/i.test(a) ? `<s>${a}</s>` : a) : '') + (b ? `<u>${b}</u>` : ''));
const ro = r => opt.roma === 'col' ? tint(r) : esc(r);
const romaLine = l => l.k.map(w => w.map(x => `<span class="q">${ro(x[1] || x[0])}</span>`).join('-')).join(' ');
function kanaHTML(l, k, r) {
  return '<span class="ln">' + l.k.map(w => '<span class="wd">' + w.map(([a, b]) => `<span class="k"><b>${esc(k ? kata(a) : a)}</b>${r ? `<i>${ro(b)}</i>` : ''}</span>`).join('') + '</span>').join('') + '</span>';
}
const voiced = c => /[a-z0-9'ぁ-ゖァ-ヺーゝゞヽヾ一-龯々〆]/i.test(c);          // 有聲音的字（標點和空格沒有）
function jpHTML(l) {
  const r = opt.roma !== 'off';
  if (opt.jp === 'none') return r ? `<div class="rl solo">${romaLine(l)}</div>` : '';
  if (opt.jp === 'kanji') return '<span class="or">' + `<span>${l.o.map(([a, b]) => b ? `<ruby class="c" data-n="${b.length}">${esc(a)}<rt>${esc(b)}</rt></ruby>` : [...a].map(c => `<span${voiced(c) ? ' class="c"' : ''}>${esc(c)}</span>`).join('')).join('')}</span></span>` + (r ? `<div class="rl">${romaLine(l)}</div>` : '');
  return kanaHTML(l, opt.jp === 'kata', r);
}
const orig = l => l.o.map(x => x[0]).join('');

/* ---------- 字幕 ---------- */
function draw(force) {
  const t = au.currentTime, on = cur >= 0 && (hold || t < L[cur].e + tail(cur) + 0.15);
  const key = [cur, on].join();
  if (!force && key === shown) return;
  shown = key;
  let main = on ? L[cur] : null, dim = false, nxt = null, zh = main;
  if (opt.sing) {
    if (!main && cur + 1 < L.length) { main = L[cur + 1]; dim = true; nxt = L[cur + 2]; }     // 間奏：先預告下一句
    else nxt = L[cur + 1];
  }
  const col = opt.roma === 'col' ? ' col' : '';
  const jp = l => l ? jpHTML(l) : '';
  const A = main && jp(main) ? `<div class="box jpl big1${col}${dim ? ' dimm' : ''}">${jp(main)}</div>` : '';
  const N = opt.sing && nxt && jp(nxt) ? `<div class="box jpl big2 dimm">${jp(nxt)}</div>` : '';
  const Z = opt.zh && (zh || (opt.sing && main)) ? `<div class="zhl${zh ? '' : ' dimm'}">${zh ? esc(zh.z) : '<span>' + esc(main.z) + '</span>'}</div>` : '';
  $('[data-slot=zh]').innerHTML = opt.zh && zh ? esc(zh.z) : '';
  $('#capb').innerHTML = opt.focus ? A + Z + N : A + N;
  $('#sep').innerHTML = A + Z + N;
  fit(); ball();
}
function fit() {
  const w = player.clientWidth, h = player.clientHeight, full = document.fullscreenElement === stage, broad = opt.view === 'full';
  if (!w) return;
  const k = 1 + opt.size * 0.08, base = Math.min(w * 0.0405, full ? 74 : broad ? h * 0.135 : 999) * k * (opt.focus && !opt.split ? 1.12 : 1), room = w - (opt.focus || opt.split ? 50 : 76);
  const set = (el, px, max) => {
    el.classList.remove('wrap'); el.style.fontSize = px + 'px';
    const r = Math.max(...[...el.children].map(c => c.offsetWidth), 1);
    if (r > max) { const p = px * max / r; el.style.fontSize = Math.max(p, 17) + 'px'; if (p < 17) el.classList.add('wrap'); }
  };
  const lay = px => {
    $$('.big1', stage).forEach(e => set(e, px, room));
    $$('.big2', stage).forEach(e => set(e, px * 0.76, room));
    $$('.zhl', stage).forEach(e => { e.style.fontSize = Math.max(16, px * 0.76 * Math.min(1, 30 / Math.max(1, e.textContent.length))) + 'px'; });
  };
  lay(base);
  // 字很大時，上方中文和下方日文可能疊在一起：縮到剛好放得下
  const crowded = () => {
    const low = $('#capb').firstElementChild, up = $('.cap.t .box');
    if (!low || opt.split) return false;
    const top = opt.focus || !up.textContent ? player.getBoundingClientRect().top : up.getBoundingClientRect().bottom;
    return low.getBoundingClientRect().top < top + 6;
  };
  for (let px = base * 0.94; px > 17 && crowded(); px *= 0.94) lay(px);
  // 寬螢幕的分離式：先留好高度，換句時版面才不會上下跳
  const jp = (opt.jp === 'none' ? 0 : opt.jp === 'kanji' ? 2.1 : 1.25) + (opt.roma === 'off' ? 0 : 0.8);
  $('#sep').style.minHeight = broad && opt.split ? Math.round(48 + (opt.dot === 'off' ? 0 : base * 0.4) + jp * base + (opt.zh ? 8 + base * 1.07 : 0) + (opt.sing ? 24 + jp * base * 0.76 : 0)) + 'px' : '';
  $$('.ball', stage).forEach(e => e.remove()); measure();
}
new ResizeObserver(() => { fit(); ball(); }).observe(player);

/* ---------- 移動圓點 ----------
   每句的 c 是每個字開口的時間，記成「距離這句開始幾秒」，所以改了開始時間，整句的字會跟著一起移動。 */
const calm = matchMedia('(prefers-reduced-motion:reduce)');
let spots = null;                                          // 目前這句每個字的位置
/* 量出每個字的位置：{box, dot, at: [{x, y, els}]} */
function measure() {
  spots = null;
  const l = L[cur], box = $(opt.split ? '#sep .big1' : '#capb .big1');
  if (opt.dot === 'off' || !box || !l || !l.c || box.classList.contains('dimm')) return;
  const o = box.getBoundingClientRect(), n = l.c.length, at = Array.from({ length: n }, () => ({ els: [] }));
  const put = (i, el, f) => { const r = el.getBoundingClientRect(); at[i].x = r.left - o.left + r.width * f; at[i].y = r.top - o.top; };
  const cells = $$('.k', box), q = $$('.q', box), or = $$('.c', box);
  if (cells.length === n) cells.forEach((e, i) => { put(i, e, 0.5); at[i].els.push(e); });
  else if (q.length !== n) return;
  else if (!or.length) q.forEach((e, i) => { put(i, e, 0.5); at[i].els.push(e); });
  else {                                                   // 漢字原文：照讀音的字數，換算成漢字上的位置
    const pos = or.flatMap(e => { const m = +e.dataset.n || 1; return Array.from({ length: m }, (_, j) => [e, (j + 0.5) / m]); });
    const len = l.k.flat().map(x => [...x[0]].filter(voiced).length), all = len.reduce((a, b) => a + b, 0) || 1;
    const em = parseFloat(getComputedStyle(box).fontSize), tops = $$('rt', box).map(e => e.getBoundingClientRect().top - o.top);
    let done = 0;
    at.forEach((p, i) => {
      const a = Math.min(pos.length - 1, Math.floor(done / all * pos.length)), b = clamp(Math.ceil((done + len[i]) / all * pos.length) - 1, a, pos.length - 1); done += len[i];
      put(i, ...pos[a]);
      if (b > a) { const x = p.x; put(i, ...pos[b]); p.x = (x + p.x) / 2; }
      p.y = Math.min(p.y, ...tops.filter(y => Math.abs(y - p.y) < em)) - em * 0.12;             // 圓點在小假名的上面，不擋住它
      p.els = [q[i], ...pos.slice(a, b + 1).map(x => x[0]).filter(e => !pos[b + 1] || pos[b + 1][0] !== e)];      // 漢字要等整個讀音唱完才變色
    });
  }
  const dot = document.createElement('i'); dot.className = 'ball'; box.append(dot);
  spots = { l, box, dot, at, em: parseFloat(getComputedStyle(box).fontSize), sung: -2 };
}
function ball() {
  if (!spots || spots.l !== L[cur]) return;                // 校正時點了別句，畫面還沒換過去
  const c = L[cur].c, t = au.currentTime - L[cur].s, { at, dot, em } = spots;
  let i = -1; while (i + 1 < c.length && c[i + 1] <= t) i++;
  const to = i + 1, from = Math.max(i, 0), wait = to < c.length ? c[to] - t : 9, hop = Math.min(0.2, i < 0 ? 0.2 : (c[to] - c[i]) * 0.7);
  let { x, y } = at[from], up = 0;
  if (wait < hop && !calm.matches) {                       // 跳向下一個字，剛好在開口時落下
    const p = 1 - wait / hop, b = at[to];
    if (b.y === y) x += (b.x - x) * p; else if (p > 0.5) ({ x, y } = b);
    up = 4 * p * (1 - p) * 0.3 * em;
  }
  dot.style.transform = `translate(${x.toFixed(1)}px,${(y - up).toFixed(1)}px)`;
  if (i !== spots.sung) { spots.sung = i; at.forEach((p, k) => p.els.forEach(e => e.classList.toggle('sung', opt.dot === 'both' && k <= i))); }
}

function progress() {
  const d = dur(), t = au.currentTime;
  $('#bar i').style.width = clamp(t / d * 100, 0, 100) + '%';
  const s = mmss(t) + ' / ' + mmss(d); if ($('#time').textContent !== s) $('#time').textContent = s;
  $('#bar').setAttribute('aria-valuemax', Math.round(d)); $('#bar').setAttribute('aria-valuenow', Math.round(t)); $('#bar').setAttribute('aria-valuetext', mmss(t));
  $('#big').hidden = !au.paused || t > 0.05;
}
function pp() { $('#pp').innerHTML = S(au.paused ? I.play : I.pause, 26); $('#cplay').innerHTML = S(au.paused ? I.play : I.pause, 22); $('#big').hidden = !au.paused || au.currentTime > 0.05; }

/* ---------- 歌詞清單 ---------- */
function drawList() {
  const col = opt.roma === 'col';
  list.innerHTML = L.map((l, i) => `<div class="li" data-i="${i}"><button class="no" aria-label="播放第 ${i + 1} 句">${i + 1}</button><div class="tx${col ? ' col' : ''}">${opt.lo && orig(l) !== l.z ? `<div class="oo">${esc(orig(l))}</div>` : ''}${kanaHTML(l, opt.jp === 'kata', opt.lr)}${opt.lz ? `<div class="zh">${esc(l.z)}</div>` : ''}</div><div class="tm">${mmss(l.s)}</div><button class="dots" aria-label="第 ${i + 1} 句的選單">${S(I.dots, 28)}</button></div>`).join('');
  marks();
}
function marks() {
  $$('.li', list).forEach((e, i) => { e.classList.toggle('cur', i === cur); e.classList.toggle('inrep', !!rep && i >= rep.a && i <= rep.b); });
  if (opt.follow && cur >= 0 && !cal) scrollIn(list, list.children[cur]);
  $('#rep').classList.toggle('on', !!rep);
  const u = $('#bar u'), d = dur(); u.hidden = !rep;
  if (rep) { u.style.left = L[rep.a].s / d * 100 + '%'; u.style.width = (L[rep.b].e - L[rep.a].s) / d * 100 + '%'; }
}
function scrollIn(box, el) { if (el) box.scrollTo({ top: el.offsetTop - (box.clientHeight - el.offsetHeight) / 2, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }
list.addEventListener('click', e => {
  const li = e.target.closest('.li'); if (!li) return;
  const i = +li.dataset.i;
  if (e.target.closest('.dots')) menu(e.target.closest('.dots'), [
    { h: S(I.rep, 22) + '重覆這句', f: () => { rep = { a: i, b: i }; playLine(i); } },
    { h: S(I.play, 22) + '播放這句', f: () => { if (rep && (i < rep.a || i > rep.b)) rep = null; playLine(i); } },
    { h: S(I.pause, 22) + '暫停', f: () => au.pause() }]);
  else { if (rep && (i < rep.a || i > rep.b)) rep = null; playLine(i); }
});

/* ---------- 選單、提示 ---------- */
let pop = null;
function closeMenu() { if (pop) { pop.remove(); pop = null; } }
function menu(anchor, items, tight) {
  const again = pop && pop.anchor === anchor; closeMenu(); if (again) return;
  pop = document.createElement('div'); pop.className = tight ? 'menu tight' : 'menu'; pop.anchor = anchor; pop.setAttribute('role', 'menu');
  items.forEach(x => {
    if (x.title) { const h = document.createElement('h4'); h.textContent = x.title; pop.append(h); return; }
    const b = document.createElement('button'); b.innerHTML = x.h; b.setAttribute('role', 'menuitem');
    if ('v' in x) { b.classList.add('ck'); b.classList.toggle('v', x.v); }
    b.disabled = !!x.off;
    b.onclick = () => { closeMenu(); x.f(); }; pop.append(b);
  });
  (document.fullscreenElement || document.body).append(pop);
  const r = anchor.getBoundingClientRect(), h = pop.offsetHeight, w = pop.offsetWidth;
  pop.style.left = clamp(r.left, 8, innerWidth - w - 8) + 'px';
  pop.style.top = (r.bottom + 4 + h <= innerHeight ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + 'px';
  const v = $('.v', pop); if (v) v.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('pointerdown', e => { if (pop && !pop.contains(e.target) && !pop.anchor.contains(e.target)) closeMenu(); });
addEventListener('scroll', closeMenu, { passive: true });
let tt; function toast(m) { $('.toast')?.remove(); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = m; (document.fullscreenElement || document.body).append(d); clearTimeout(tt); tt = setTimeout(() => d.remove(), 6000); }

/* ---------- 套用設定 ---------- */
function apply(listToo) {
  save();
  stage.classList.toggle('split', opt.split); stage.classList.toggle('wide', opt.view === '21'); stage.classList.toggle('full', opt.view === 'full'); stage.classList.toggle('focus', opt.focus); stage.classList.toggle('sing', opt.sing);
  document.body.classList.toggle('tips', opt.tips);
  const c = (id, k, v) => $(id).classList.toggle(k, v);
  c('#mjp', 'on', opt.jp !== 'none'); c('#mro', 'on', opt.roma !== 'off'); c('#mzh', 'on', opt.zh); c('#sing', 'on', opt.sing); c('#focus', 'on', opt.focus); c('#dot', 'on', opt.dot !== 'off'); stage.classList.toggle('dotted', opt.dot !== 'off'); c('#lead', 'on', opt.lead > 0);
  c('#s0', 's', !opt.split); c('#s1', 's', opt.split); c('#w0', 's', opt.view === '16'); c('#w1', 's', opt.view === '21'); c('#w2', 's', opt.view === 'full'); c('#tips', 'y', opt.tips); c('#loop', 'on', opt.loop);
  $$('.tabs [data-t]').forEach(b => b.classList.toggle('a', opt[b.dataset.t])); $('#cal').classList.toggle('a', cal);
  $('#fs').textContent = (opt.size > 0 ? '+' : '') + opt.size; $('#rate').textContent = opt.rate + 'x';
  au.playbackRate = opt.rate; au.defaultPlaybackRate = opt.rate; au.volume = opt.vol; $('#vol').value = au.muted ? 0 : opt.vol; $('#mute').innerHTML = S(au.muted || !opt.vol ? I.mute : I.vol, 26);
  if (listToo) drawList();
  draw(true);
}
const click = (id, f) => $(id).addEventListener('click', e => { f(e); if (!e.currentTarget.matches(':focus-visible')) e.currentTarget.blur(); });
const choose = (k, listToo) => ([v, h]) => ({ h, v: opt[k] === v, f: () => { opt[k] = v; apply(listToo); } });
click('#mjp', () => menu($('#mjp'), [['hira', '全平假名'], ['kata', '全片假名'], ['kanji', '漢字原文加假名'], ['none', '不顯示日文']].map(choose('jp', true))));
click('#mro', () => menu($('#mro'), [['on', '顯示羅馬拼音'], ['col', '母音紅、子音藍'], ['off', '不顯示羅馬拼音']].map(choose('roma', true))));
click('#mzh', () => menu($('#mzh'), [[true, '顯示中文翻譯'], [false, '不顯示中文翻譯']].map(choose('zh'))));
click('#part', () => menu($('#part'), [...Object.keys(PARTS).map(p => ({ h: PARTS[p][1], v: p === part(), off: !has(p), f: () => { if (p === part()) return; opt.part = p; save(); swap(!au.paused); } })),
  ...(Object.keys(PARTS).every(has) ? [] : [{ title: '這首的檔案還不完整，請執行「更新歌曲.bat」' }])]));
click('#lead', () => menu($('#lead'), [[0, '預設'], ...[0.2, 0.4, 0.6, 0.8, 1].map(x => [x, `字幕提早 ${x.toFixed(1)} 秒`])].map(choose('lead'))));
click('#rate', () => menu($('#rate'), [2, 1.75, 1.5, 1.33, 1.25, 1.2, 1.15, 1.1, 1.05, 1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.66, 0.5, 0.25].map(x => [x, x + 'x']).map(choose('rate')), true));
click('#first', () => playLine(rep && rep.a !== rep.b ? rep.a : 0)); click('#prev', () => step(-1)); click('#again', () => playLine(Math.max(cur, 0))); click('#next', () => step(1));
click('#sing', () => { opt.sing = !opt.sing; apply(); });
click('#dot', () => menu($('#dot'), [['dot', '移動圓點'], ['both', '移動圓點，唱過的字變色'], ['off', '不顯示']].map(choose('dot'))));
click('#focus', () => { opt.focus = !opt.focus; if (opt.focus) opt.split = false; apply(); });
click('#full', () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen().catch(() => toast('這個瀏覽器不能切換全螢幕')));
document.addEventListener('fullscreenchange', () => { closeMenu(); const f = !!document.fullscreenElement; $('#full').innerHTML = S(f ? I.unfull : I.full); $('#full').dataset.tip = f ? '結束全螢幕' : '全螢幕'; setTimeout(fit, 60); });
click('#fm', () => { opt.size = Math.max(-6, opt.size - 1); apply(); }); click('#fp', () => { opt.size = Math.min(10, opt.size + 1); apply(); });
click('#tips', () => { opt.tips = !opt.tips; apply(); });
click('#s0', () => { opt.split = false; apply(); }); click('#s1', () => { opt.split = true; opt.focus = false; apply(); });
[['#w0', '16'], ['#w1', '21'], ['#w2', 'full']].forEach(([id, v]) => click(id, () => { opt.view = v; apply(); }));
click('#loop', () => { opt.loop = !opt.loop; apply(); }); click('#pp', toggle); click('#mute', () => { au.muted = !au.muted; apply(); });
$('#vol').addEventListener('input', e => { opt.vol = +e.target.value; au.muted = false; apply(); });
$$('.tabs [data-t]').forEach(b => b.addEventListener('click', () => { opt[b.dataset.t] = !opt[b.dataset.t]; if (cal) showCal(false); apply(true); b.blur(); }));
player.addEventListener('click', e => { if (!e.target.closest('.ctl')) toggle(); });

const bar = $('#bar'); let drag = false;
const seekTo = e => { const r = bar.getBoundingClientRect(); hold = null; au.currentTime = clamp((e.clientX - r.left) / r.width, 0, 1) * dur(); tick(); };
bar.addEventListener('pointerdown', e => { drag = true; bar.setPointerCapture(e.pointerId); seekTo(e); });
bar.addEventListener('pointermove', e => { if (drag) seekTo(e); });
['pointerup', 'pointercancel'].forEach(n => bar.addEventListener(n, () => { drag = false; }));

/* ---------- AB 段循環 ---------- */
const ab = $('#ab');
click('#rep', () => {
  const o = L.map((l, i) => `<option value="${i}">(${i + 1}) ${esc(orig(l))}</option>`).join(''); $('#aa').innerHTML = o; $('#bb').innerHTML = o;
  const c = Math.max(cur, 0); $('#aa').value = rep ? rep.a : c; $('#bb').value = rep ? rep.b : c;
  ab.showModal();
});
$$('[data-x]', ab).forEach(b => b.onclick = () => ab.close());
ab.addEventListener('click', e => { if (e.target === ab) ab.close(); });
$('#abok').onclick = () => { const x = +$('#aa').value, y = +$('#bb').value; rep = { a: Math.min(x, y), b: Math.max(x, y) }; ab.close(); playRep(); };
$('#abclr').onclick = () => { rep = null; ab.close(); marks(); };

/* ---------- 換歌 ---------- */
const enc = p => p.split('/').map(encodeURIComponent).join('/').replace(/%2E%2E/gi, '..');
const sigT = a => a.map(l => l.s + ',' + l.e).join(';'), sigC = a => a.map(l => (l.c || []).join()).join(';'), base = s => sigT(s.lines);
const hash = s => { let h = 7; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return h; };
let disk = ['', ''];                     // 電腦裡的字幕檔、逐字檔現在的內容，「?」是不確定
const check = () => { dirtyT = sigT(L) !== disk[0]; dirtyC = sigC(L) !== disk[1]; };
function load(id) {
  song = SONGS.find(s => s.id === id) || SONGS[0];
  opt.song = song.id; save(); au.pause();
  L = song.lines.map(l => ({ ...l, ca: l.ca || l.c }));
  const mine = store.get('time.' + song.id, null);             // 你校正過、但還沒更新進歌曲資料的時間
  disk = [base(song), sigC(song.lines)];
  if (mine && mine.base === base(song) && mine.t.length === L.length) { mine.t.forEach(([s, e], i) => { L[i].s = s; L[i].e = e; }); }
  else if (mine) store.del('time.' + song.id);
  if (mine && mine.base === disk[0]) disk[0] = mine.saved ? sigT(L) : '?';
  const words = store.get('char.' + song.id, null);            // 改過的字也一樣，一句一句核對
  if (words) {
    const ok = Object.entries(words.l).filter(([i, [o, c]]) => L[i] && L[i].c && L[i].c.join() === o && c.length === L[i].c.length);
    ok.forEach(([i, [, c]]) => { L[i].c = c; });
    if (ok.length || !words.saved && words.base === hash(disk[1])) disk[1] = words.saved ? sigC(L) : '?'; else store.del('char.' + song.id);
  }
  check();
  cur = -1; hold = null; rep = null; shown = ''; undo = []; sel = 0; view.a = Math.max(0, L[0].s - 3);
  wantPlay = false; au.src = enc(sound()); label();
  document.title = song.title + '－' + song.artist + '｜唱歌學日文'; $('#sname').textContent = $('#songs').title = song.title + (SONGS.some(s => s !== song && s.title === song.title) ? '（' + song.artist + '）' : '');
  const c = $('#cover'), n = $('#nocover'); c.hidden = !song.cover; n.hidden = !!song.cover;
  if (song.cover) { c.src = enc(song.cover); c.alt = song.title + ' 封面'; } else c.removeAttribute('src');
  $('b', n).textContent = song.title; $('span', n).textContent = song.artist;
  list.scrollTop = 0; apply(true); progress(); pp();
  if (cal) showCal(true);
}
click('#songs', () => {
  const items = []; let a = '';
  SONGS.forEach(s => { if (s.artist !== a) { a = s.artist; items.push({ title: a }); } items.push({ h: esc(s.title), v: s === song, f: () => load(s.id) }); });
  menu($('#songs'), items);
});

/* ---------- 校正時間 ---------- */
const view = { a: 0, w: 30 }; let peaks = new Uint8Array(0), wdrag = null;
const cv = $('#wave'), tb = $('#tb');
function showCal(on) {
  cal = on; $('#calbox').hidden = !on; list.hidden = on; $('#cal').classList.toggle('a', on);
  if (!on) { drawList(); return; }
  const b = atob(song.wave); peaks = Uint8Array.from(b, c => c.charCodeAt(0));
  sel = clamp(cur < 0 ? 0 : cur, 0, L.length - 1); table(); pick(sel, true);
}
click('#cal', () => showCal(!cal));
const doubt = l => l.q ? `⚠ 可能${l.q > 0 ? '太早' : '太晚'} ${Math.abs(l.q).toFixed(1)} 秒` : l.a && l.a[2] < 0.5 ? '⚠ 沒把握' : '';     // q：第二個 AI 認為差幾秒
const edited = l => !!l.c && l.c.some((v, j) => v !== l.ca[j]);
const touched = l => l.a && (Math.abs(l.a[0] - l.s) > 0.02 || Math.abs(l.a[1] - l.e) > 0.02);
function table() {
  $('tbody', tb).innerHTML = L.map((l, i) => `<tr data-i="${i}"><td class="n">${i + 1}</td><td class="j">${esc(orig(l))}</td><td class="w"></td><td class="t"></td><td class="r"><button class="b2" data-d="-0.1">−0.1 秒</button> <button class="b2" data-d="0.1">＋0.1 秒</button></td></tr>`).join('');
  cells();
}
function cells() {
  $$('tr', tb).forEach((r, i) => {
    const l = L[i]; r.classList.toggle('cur', i === sel); $('.t', r).textContent = mmssd(l.s) + ' → ' + mmssd(l.e);
    $('.w', r).innerHTML = touched(l) ? '<span class="done">已校正</span>' : edited(l) ? '<span class="done">字已校正</span>' : doubt(l) ? `<span class="warn">${doubt(l)}</span>` : '';
  });
  const n = L.filter(l => doubt(l) && !touched(l) && !edited(l)).length;
  $('#weak').innerHTML = n ? ` 標示 <span class="warn">⚠</span> 的 ${n} 句請優先檢查。` : '';
  $('#undo').disabled = !undo.length; $('#csave').textContent = dirtyT || dirtyC ? '儲存校正 ●' : '儲存校正';
}
function pick(i, scroll) {
  i = clamp(i, 0, L.length - 1); if (i !== sel || !L[i].c || cs >= L[i].c.length) cs = 0;
  sel = i;
  if (L[sel].s < view.a + 1 || L[sel].e > view.a + view.w - 1) view.a = clamp(L[sel].s - view.w * 0.15, 0, Math.max(0, dur() - view.w));
  $$('tr', tb).forEach((r, k) => r.classList.toggle('cur', k === sel));
  if (scroll !== false || !au.paused) scrollIn(tb, $$('tr', tb)[sel]);
  info(); wave();
}
const snap = () => { undo.push(L.map(l => [l.s, l.e, l.c])); if (undo.length > 100) undo.shift(); };      // c 改的時候都是換一個新的陣列
/* 改過就先記在瀏覽器裡，關掉網頁也不會不見 */
function keep() {
  check(); remember(); shown = ''; cells(); info(); marks(); wave(); ball();
}
function remember() {
  store.set('time.' + song.id, { base: base(song), t: L.map(l => [l.s, l.e]), saved: !dirtyT });
  const l = {}; song.lines.forEach((x, i) => { if (x.c && x.c.join() !== L[i].c.join()) l[i] = [x.c.join(), L[i].c]; });
  store.set('char.' + song.id, { base: hash(sigC(song.lines)), l, saved: !dirtyC });
}
const r2 = x => Math.round(x * 100) / 100;
/* 改開始時間。push=true（按空白鍵標記）時，後面被擠到的句子會往後讓。 */
function setS(i, t, push) {
  const old = L[i].s, p = L[i - 1], glued = p && Math.abs(p.e - old) < 0.05;
  t = clamp(t, p ? p.s + 0.3 : 0, push ? dur() - 0.3 : (i + 1 < L.length ? L[i + 1].s - 0.3 : dur() - 0.3));
  L[i].s = r2(t);
  if (p && (glued || p.e > t)) p.e = r2(t);
  if (L[i].e < t + 0.3) L[i].e = r2(t + 0.3);
  for (let k = i + 1; k < L.length && L[k].s < L[k - 1].s + 0.3; k++) { L[k].s = r2(L[k - 1].s + 0.3); L[k].e = Math.max(L[k].e, r2(L[k].s + 0.3)); }
  for (let k = i; k + 1 < L.length; k++) L[k].e = Math.min(L[k].e, L[k + 1].s);
}
function setE(i, t) { L[i].e = r2(clamp(t, L[i].s + 0.3, i + 1 < L.length ? L[i + 1].s : dur())); }
function mark() { snap(); setS(sel, au.currentTime, true); keep(); if (sel + 1 < L.length) pick(sel + 1); }
tb.addEventListener('click', e => {
  const r = e.target.closest('tr'); if (!r) return; const i = +r.dataset.i, b = e.target.closest('[data-d]'); pick(i, false);
  if (b) { snap(); setS(i, L[i].s + +b.dataset.d); keep(); b.blur(); } else { cur = i; hold = null; }
});
tb.addEventListener('dblclick', e => { const r = e.target.closest('tr'); if (r && !e.target.closest('button')) playLine(+r.dataset.i); });
click('#cplay', toggle); click('#cmark', mark);
let tryEnd = 0;
click('#ctry', () => { const i = sel; rep = null; playLine(i); tryEnd = L[i].e + 0.3; });
au.addEventListener('timeupdate', () => { if (tryEnd && au.currentTime >= tryEnd) { tryEnd = 0; au.pause(); } });
au.addEventListener('pause', () => { tryEnd = 0; });
click('#zi', () => zoom(0.6)); click('#zo', () => zoom(1 / 0.6));
function zoom(k) { const c = view.a + view.w / 2; view.w = clamp(view.w * k, 6, 120); view.a = clamp(c - view.w / 2, 0, Math.max(0, dur() - view.w)); wave(); }
click('#undo', () => { const u = undo.pop(); if (!u) return; u.forEach(([s, e, c], i) => { Object.assign(L[i], { s, e, c }); }); keep(); });
click('#reset', () => {
  if (!L.every(l => l.a)) { toast('這首歌沒有保留 AI 的原始結果'); return; }
  snap(); L.forEach(l => { [l.s, l.e] = l.a; l.c = l.ca; }); keep(); toast('整首歌的句子和字都還原成 AI 的時間了。後悔的話請按「復原」。');
});

/* 準備畫布，回傳 [畫筆, 寬, 高] */
function sheet(c) {
  const w = c.clientWidth, h = c.clientHeight, d = devicePixelRatio || 1, g = c.getContext('2d');
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  return [g, w, h];
}
/* 聲波：從 a 秒開始的 len 秒，畫在 mid 上下 amp 之內 */
function bars(g, w, a, len, mid, amp) {
  const n = Math.max(1, Math.floor(w / 3)); g.fillStyle = '#8b98a5';
  for (let k = 0; k < n; k++) { const p = Math.floor((a + len * k / n) * song.rate), q = Math.max(p + 1, Math.floor((a + len * (k + 1) / n) * song.rate)); let m = 0; for (let j = p; j < q; j++) m = Math.max(m, peaks[j] || 0); const y = m / 255 * amp; g.fillRect(k * w / n, mid - y, 2, y * 2 + 1); }
}
function wave() {
  if (!cal || !cv.clientWidth) return;
  const t = au.currentTime; if (!au.paused && !wdrag && (t < view.a || t > view.a + view.w * 0.9)) view.a = clamp(t - view.w * 0.1, 0, Math.max(0, dur() - view.w));
  const [g, w, h] = sheet(cv), x = s => (s - view.a) / view.w * w;
  L.forEach((l, i) => { if (l.e < view.a || l.s > view.a + view.w) return; g.fillStyle = i === sel ? 'rgba(255,235,59,.18)' : 'rgba(124,196,255,.09)'; g.fillRect(x(l.s), 0, x(l.e) - x(l.s), h); });
  bars(g, w, view.a, view.w, h / 2 + 8, (h - 56) / 2);
  g.font = '700 17px sans-serif';
  L.forEach((l, i) => { if (l.e < view.a - 1 || l.s > view.a + view.w + 1) return; g.fillStyle = '#7cc4ff'; g.fillRect(x(l.e) - 1, h * .55, i === sel ? 3 : 1.5, h); g.fillStyle = '#ffeb3b'; g.fillRect(x(l.s) - 1, 0, i === sel ? 4 : 2, h); g.fillText(i + 1, x(l.s) + 7, 20); });
  g.fillStyle = '#e0492f'; g.fillRect(x(t) - 1, 0, 2, h);
  g.fillStyle = '#aaa'; g.font = '13px sans-serif'; const stp = view.w > 60 ? 10 : view.w > 15 ? 5 : 1; for (let s = Math.ceil(view.a / stp) * stp; s < view.a + view.w; s += stp) { g.fillRect(x(s), h - 5, 1, 5); g.fillText(mmss(s), x(s) + 3, h - 4); }
  strip();
}
const near = e => {
  const r = cv.getBoundingClientRect(), t = view.a + (e.clientX - r.left) / r.width * view.w, tol = 9 / r.width * view.w, low = (e.clientY - r.top) > r.height * .55; let hit = null, best = tol;
  L.forEach((l, i) => { const a = Math.abs(l.s - t), b = Math.abs(l.e - t), bonus = i === sel ? 0.8 : 1; if (a * bonus < best) { best = a * bonus; hit = { i, k: 's' }; } if (low && b * bonus < best && !(L[i + 1] && Math.abs(L[i + 1].s - l.e) < 0.05)) { best = b * bonus; hit = { i, k: 'e' }; } });
  return { t, hit };
};
cv.addEventListener('pointerdown', e => { const { t, hit } = near(e); if (hit) { snap(); wdrag = hit; cv.setPointerCapture(e.pointerId); sel = hit.i; pick(sel); } else { hold = null; au.currentTime = clamp(t, 0, dur()); const i = L.findIndex(l => t >= l.s && t < l.e); if (i >= 0) pick(i); wave(); } });
cv.addEventListener('pointermove', e => { const { t, hit } = near(e); cv.style.cursor = hit || wdrag ? 'ew-resize' : 'crosshair'; if (wdrag) { (wdrag.k === 's' ? setS : setE)(wdrag.i, t); cells(); wave(); } });
['pointerup', 'pointercancel'].forEach(n => cv.addEventListener(n, () => { if (wdrag) { wdrag = null; keep(); } }));
cv.addEventListener('wheel', e => { e.preventDefault(); view.a = clamp(view.a + (e.deltaY || e.deltaX) / 600 * view.w, 0, Math.max(0, dur() - view.w)); wave(); }, { passive: false });

/* ---------- 校正單一個字 ----------
   放大選到的那一句。字的時間記成「距離這句開始幾秒」，拖過頭碰到旁邊的字，會推著它一起走。 */
const cw = $('#cw'), GAP = 0.05, CH = 28; let cs = 0, cdrag = null, chips = [];      // cs：選到第幾個字
const span = l => ({ a: l.s - 0.3, w: l.e - l.s + 0.6 });
/* 從 c0 開始，把第 j 個字移到 v，回傳新的一排時間 */
function slide(l, j, v, c0) {
  const n = c0.length, c = c0.slice(), end = Math.max(l.e - l.s - GAP, c0[n - 1]), gap = k => Math.min(GAP, c0[k + 1] - c0[k]);
  let lo = 0, hi = end; for (let k = 0; k < j; k++) lo += gap(k); for (let k = j; k < n - 1; k++) hi -= gap(k);
  c[j] = r2(clamp(v, Math.min(lo, c0[j]), Math.max(hi, c0[j])));
  for (let k = j - 1; k >= 0 && c[k] > c[k + 1] - gap(k) + 1e-6; k--) c[k] = r2(c[k + 1] - gap(k));
  for (let k = j + 1; k < n && c[k] < c[k - 1] + gap(k - 1) - 1e-6; k++) c[k] = r2(c[k - 1] + gap(k - 1));
  return c;
}
function strip() {
  const [g, w, h] = sheet(cw), l = L[sel], v = span(l), x = s => (s - v.a) / v.w * w, t = au.currentTime, low = h - 18;
  g.fillStyle = 'rgba(255,235,59,.12)'; g.fillRect(x(l.s), 0, x(l.e) - x(l.s), h);
  bars(g, w, v.a, v.w, low - 30, 28);
  g.fillStyle = '#ffeb3b'; g.fillRect(x(l.s) - 1, 0, 2, h); g.fillStyle = '#7cc4ff'; g.fillRect(x(l.e) - 1, 0, 2, h);
  g.fillStyle = '#aaa'; g.font = '13px sans-serif'; const stp = v.w * 50 > w ? 5 : 1; for (let s = Math.ceil(v.a / stp) * stp; s < v.a + v.w; s += stp) { g.fillRect(x(s), h - 5, 1, 5); g.fillText(mmss(s), x(s) + 3, h - 4); }
  chips = [];
  if (!l.c) { g.font = '17px sans-serif'; g.fillText('這一句還沒有逐字時間。執行「更新歌曲.bat」就會分析。', 16, 34); }
  else {
    g.font = '600 19px "Noto Sans JP","Meiryo",sans-serif'; g.textAlign = 'center';
    const ends = [-99, -99, -99];                          // 字太擠時排成三層
    l.k.flat().forEach(([a], j) => {
      const m = Math.max(26, g.measureText(a).width + 10), p = x(l.s + l.c[j]); let r = ends.findIndex(e => e < p - m / 2 - 1); if (r < 0) r = ends.indexOf(Math.min(...ends));
      ends[r] = p + m / 2; chips.push({ j, a, x: p, w: m, y: 3 + r * (CH + 3) });
    });
    let on = -1; if (t >= l.s && t < l.e) while (on + 1 < l.c.length && l.s + l.c[on + 1] <= t + 0.005) on++;
    chips.sort((a, b) => (a.j === cs) - (b.j === cs));     // 選到的字畫在最上面
    chips.forEach(c => { g.fillStyle = c.j === cs ? '#ffeb3b' : '#ffd98a99'; g.fillRect(c.x - (c.j === cs ? 1 : 0.5), c.y + CH, c.j === cs ? 2 : 1, low - c.y - CH); });
    chips.forEach(c => {
      g.fillStyle = c.j === on ? '#e0492f' : l.c[c.j] !== l.ca[c.j] ? '#2f7a3a' : '#46525e'; g.beginPath(); g.roundRect(c.x - c.w / 2, c.y, c.w, CH, 6); g.fill();
      if (c.j === cs) { g.strokeStyle = '#ffeb3b'; g.lineWidth = 2.5; g.stroke(); }
      g.fillStyle = '#fff'; g.fillText(c.a, c.x, c.y + 21);
    });
    g.textAlign = 'left';
  }
  g.fillStyle = '#e0492f'; if (t >= v.a && t <= v.a + v.w) g.fillRect(x(t) - 1, 0, 2, h);
}
function info() {
  const l = L[sel]; $('#ctools').hidden = !l.c; if (!l.c) return;
  const v = l.c[cs], a = l.ca[cs];
  $('#cinfo').innerHTML = `<b>${esc(l.k.flat()[cs][0])}</b>這句開始後 ${v.toFixed(2)} 秒${v === a ? '' : `<span class="done">（AI：${a.toFixed(2)} 秒）</span>`}`;
  $('#creset').disabled = !edited(l);
}
/* 指到哪個字：先看字，再看字下面的線 */
const grab = e => {
  const r = cw.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, v = span(L[sel]), far = e.pointerType === 'touch' ? 12 : 3; let hit = null, best = far;
  chips.forEach(c => { const d = Math.hypot(Math.max(Math.abs(x - c.x) - c.w / 2, 0), Math.max(Math.abs(y - c.y - CH / 2) - CH / 2, 0)); if (d <= best) { best = d; hit = c; } });
  if (!hit) { best = far + 4; chips.forEach(c => { const d = Math.abs(x - c.x); if (y > c.y && d <= best) { best = d; hit = c; } }); }
  return { t: v.a + x / r.width * v.w, j: hit ? hit.j : -1 };
};
const go = t => { hold = null; au.currentTime = clamp(t, 0, dur()); wave(); };
cw.addEventListener('pointerdown', e => {
  if (e.button) return;
  const { t, j } = grab(e), l = L[sel]; if (j < 0) { go(t); return; }
  cs = j; cdrag = { l, j, off: t - l.s - l.c[j], from: l.c, x: e.clientX, on: false }; cw.setPointerCapture(e.pointerId); info(); strip();
});
cw.addEventListener('pointermove', e => {
  const { t, j } = grab(e); cw.style.cursor = j >= 0 || cdrag ? 'ew-resize' : 'crosshair'; if (!cdrag) return;
  const d = cdrag; if (!d.on) { if (Math.abs(e.clientX - d.x) < 3) return; d.on = true; snap(); }
  d.l.c = slide(d.l, d.j, t - d.l.s - d.off, d.from); info(); strip(); ball();
});
cw.addEventListener('pointerup', () => { const d = cdrag; cdrag = null; if (!d) return; if (d.on) keep(); else go(d.l.s + d.l.c[d.j]); });
cw.addEventListener('pointercancel', () => { const d = cdrag; cdrag = null; if (d && d.on) { d.l.c = d.from; undo.pop(); keep(); } });
$$('[data-c]').forEach(b => b.addEventListener('click', () => { const l = L[sel], c = slide(l, cs, l.c[cs] + +b.dataset.c, l.c); b.blur(); if (c.join() === l.c.join()) return; snap(); l.c = c; keep(); }));
click('#creset', () => { const l = L[sel]; if (!edited(l)) return; snap(); l.c = l.ca; keep(); });

/* ---------- 存回歌手資料夾 ---------- */
const tc = t => { const m = Math.max(0, Math.round(t * 1000)), p = (n, k = 2) => String(n).padStart(k, '0'); return `${p(Math.floor(m / 3600000))}:${p(Math.floor(m / 60000) % 60)}:${p(Math.floor(m / 1000) % 60)},${p(m % 1000, 3)}`; };
const srt = () => L.map((l, i) => {
  const o = orig(l), k = l.k.map(w => w.map(x => x[0]).join('')).join(' '), r = l.k.map(w => w.map(x => x[1] || ([...x[0]].some(voiced) ? x[0] : '')).filter(Boolean).join('-')).join(' ');
  return `${i + 1}\n${tc(l.s)} --> ${tc(l.e)}\n${[o, ...(l.k.flat().some(x => x[1]) ? [k, r] : []), ...(l.z === o ? [] : [l.z])].filter(Boolean).join('\n')}\n\n`;
}).join('');
/* 逐字檔：格式和 tools/lyrics.py 的 write_chars 一樣。手動改過的字多記一個數字，是 AI 原本算的時間。 */
const num = v => Number.isInteger(v) ? v.toFixed(1) : String(v);
const charFile = () => `{\n "說明": ${JSON.stringify(window.CHARS_NOTE || '')},\n "音檔": "${song.tag}",\n "句": [\n${L.map(l => { const u = l.k.flat(); return '  [' + (l.c || []).map((v, j) => `[${JSON.stringify(u[j][0])},${num(v)}${v === l.ca[j] ? '' : ',' + num(l.ca[j])}]`).join(',') + ']'; }).join(',\n')}\n ]\n}\n`;
let home = null;                                           // 選過的資料夾，網頁開著的時候不用再選
/* 選到歌手資料夾，或它的上一層都可以。裡面要找得到這首歌原本的字幕檔，才不會存錯地方。 */
async function folder(s) {
  const has = d => d.getFileHandle(s.srt).then(() => true, () => false);
  const look = async d => { if (await has(d)) return d; const k = await d.getDirectoryHandle(s.artist).catch(() => null); return k && await has(k) ? k : null; };
  let d = home && await look(home);
  if (!d) { toast(`請選「${s.artist}」資料夾，或它的上一層。`); home = await showDirectoryPicker({ id: 'sing', mode: 'readwrite', startIn: 'documents' }); d = await look(home); }
  if (!d) { home = null; throw new Error(`這個資料夾裡找不到「${s.srt}」。請選「${s.artist}」資料夾，再存一次。`); }
  return d;
}
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
click('#csave', async () => {
  const s = song, none = !dirtyT && !dirtyC, out = [], now = [sigT(L), sigC(L)];     // 只存改過的那一種，都沒改就兩種都存
  if (dirtyT || none) out.push(['字幕檔', s.srt, srt()]);
  if ((dirtyC || none) && L.some(l => l.c)) out.push(['逐字檔', s.chars, charFile()]);
  const names = out.map(x => x[0]).join('和');
  try {
    if (window.showDirectoryPicker) {
      const d = await folder(s);
      for (const [, name, text] of out) { const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); }
      toast(`已把${names}存回「${d.name}」資料夾。`);
    } else {
      out.forEach(([, name, text]) => download(name, text));
      toast(`已下載${names}。請移到「${s.artist}」資料夾，取代原本的檔案。`);
    }
  } catch (e) { if (e.name !== 'AbortError') toast('沒有儲存：' + e.message); return; }
  if (s !== song) return;
  disk = now; check(); remember(); cells();
});

/* ---------- 鍵盤 ---------- */
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key.toLowerCase() === 'z' && cal) { e.preventDefault(); $('#undo').click(); return; }
  if (e.ctrlKey || e.altKey || e.metaKey || ab.open || e.target.matches('select,textarea,input:not([type=range])')) return;
  if (e.key === 'Escape') { closeMenu(); return; }
  if (pop) { if (e.key.startsWith('Arrow')) { e.preventDefault(); const b = $$('button:enabled', pop), i = b.indexOf(document.activeElement); b[(i + (e.key === 'ArrowUp' ? -1 : 1) + b.length) % b.length].focus(); } return; }
  if (e.target.matches('input[type=range]') && e.key.startsWith('Arrow')) return;
  if (e.key === ' ' && e.target.matches('button:focus-visible')) return;       // 用 Tab 選到按鈕時，空白鍵就是按下它
  const act = { ' ': () => cal ? (e.repeat || mark()) : (e.repeat || toggle()), '0': toggle, '1': () => $('#first').click(), ArrowDown: () => $('#first').click(), ArrowUp: () => $('#again').click(), ArrowLeft: () => step(-1), ArrowRight: () => step(1) }[e.key];
  if (act) { e.preventDefault(); act(); }
});
addEventListener('resize', () => { closeMenu(); wave(); });
load(opt.song);
})();
