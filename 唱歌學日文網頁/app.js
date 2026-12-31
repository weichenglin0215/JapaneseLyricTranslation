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
const opt = Object.assign({ lag: 0.1, oct: false, spk: false, jp: 'hira', roma: 'on', zh: true, lead: 0, size: 0, split: false, view: 'full', tips: true, focus: false, sing: false,
  loop: true, rate: 1, vol: 1, mute: false, chart: false, follow: true, lo: true, lr: true, lz: true, song: '', part: 'all', dot: 'dot' }, store.get('opt', {}));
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
Object.assign(I, {
  pit: '<path d="M2.500 17h4.500M8.500 12.500h4M14 7h4M18.500 11h3.500" stroke-width="3"/><path d="M2 21h20" stroke-width="1.200"/>', rec: '<circle cx="12" cy="12" r="9.3"/><circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1.500" fill="currentColor"/>',
  back: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.800" y="13.500" width="4.400" height="7" rx="1.500"/><rect x="16.800" y="13.500" width="4.400" height="7" rx="1.500"/><path d="M10.300 11.500v6l4.500-3z" fill="currentColor"/>',
  lag: '<path d="M12 3v18" stroke-dasharray="2.500 2.500"/><path d="M2.500 12H9M6 8.500L9.500 12 6 15.500M21.500 12H15M18 8.500L14.500 12l3.500 3.500"/>', save: '<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M4 20h16"/>',
});
const CAR = '<em class="car"></em>';

if (!SONGS.length) { app.innerHTML = '<p class="empty">還沒有歌曲資料。<br>請先點兩下「更新歌曲.bat」，完成後重新整理這一頁。</p>'; return; }

/* ---------- 畫面 ---------- */
const bt = (id, icon, tip, extra = '') => `<button class="bt" id="${id}" data-tip="${tip}" aria-label="${tip}">${icon}${extra}</button>`;
app.innerHTML = `
<div id="stage">
  <div class="player" id="player">
    <img class="cover" id="cover" alt="" hidden><div class="nocover" id="nocover" hidden><b></b><span></span></div>
    <canvas class="pitc" id="pitc" aria-label="音階圖"></canvas>
    <div class="cap t"><div class="box zhl" data-slot="zh"></div></div>
    <div class="cap b" id="capb"></div>
    <div class="big" id="big">${S(I.play, 60)}</div>
    <div class="ctl" id="ctl">
      <div class="bar" id="bar" role="slider" tabindex="0" aria-label="播放進度" aria-valuemin="0"><div><u></u><i></i></div></div>
      <div class="row">
        <button id="pp" class="edgel" data-tip="播放／暫停（空白鍵）" aria-label="播放／暫停"></button>
        <button id="mute" data-tip="靜音" aria-label="靜音"></button><input type="range" id="vol" min="0" max="1" step="0.05" aria-label="音量">
        <span class="time" id="time">0:00 / 0:00</span><span class="sp"></span><button id="pts" class="pts" hidden data-tip="看分數" aria-live="polite"></button>
        <button id="redo" class="word" hidden data-tip="清掉剛剛的分數，重新唱">重新計分</button><button id="view" class="word" hidden data-tip="打開「這次的分數」">查看分數</button>
        <button id="rate" data-tip="播放速度" aria-label="播放速度"></button>
        <button id="loop" class="edge" data-tip="整首自動重播" aria-label="整首自動重播">${S(I.loop, 26)}</button>
      </div>
    </div>
  </div>
  <div class="sep" id="sep"></div>
  <div class="pad">
    <div class="g gl">${bt('mjp', 'あ ' + CAR, '日文顯示方式')}${bt('mro', 'abc ' + CAR, '羅馬拼音顯示方式')}${bt('mzh', '中 ' + CAR, '中文翻譯開關')}${bt('part', '<span id="pname">原曲</span>' + CAR, '選擇聲音：原曲、主唱變小聲、和聲＋音樂、只有主唱…')}</div>
    <div class="g gm">${bt('first', S(I.one), '播放第一句（↓）')}${bt('prev', S(I.l), '播放上一句（←）')}${bt('again', S(I.u), '重播目前這句（↑）')}${bt('next', S(I.r), '播放下一句（→）')}${bt('rec', S(I.rec), '錄音：錄下你唱的')}
      ${bt('rep', S(I.rep), '重複播放')}${bt('sing', S(I.mic), '練唱模式：多顯示下一句')}${bt('focus', S(I.foc), '認真模式：黑底大字')}${bt('dot', S(I.dot), '移動圓點：指出現在唱到哪個字')}${bt('replay', S(I.back), '回放錄音')}</div>
    <div class="g gr">${bt('pit', S(I.pit), '音階圖：用麥克風比對音高')}${bt('oct', '八度', '八度調整：整句差八度也算唱對')}${bt('lead', S(I.gau) + CAR, '字幕提早出現')}${bt('lag', S(I.lag) + CAR, '對齊：麥克風慢了幾秒；喇叭聲檢查')}${bt('full', S(I.full), '全螢幕')}</div>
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
  <div class="ft"><button class="p" id="abok">確定</button><button id="abclr">清除循環設定</button><button data-x>關閉</button></div></dialog>
<dialog id="card"><h3><span>這次的分數</span><button data-x aria-label="關閉">✕</button></h3><div id="cardb"></div><div class="ft"><button id="cardz">重新計分</button><button class="p" data-x>關閉</button></div></dialog>`;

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
  if (play) {                                                // 回放：跳到錄音裡唱這一句的地方，唱過好幾次就聽最後一次
    const k = play.takes.map(x => x.i).lastIndexOf(i); if (k < 0) toast(`這次錄音沒有唱第 ${i + 1} 句。`); else playTake(k); return;
  }
  if (rep && rep.a === rep.b) rep = { a: i, b: i };          // 單句重複時，循環跟著換句
  cur = i; hold = { i, until: st(i) };
  au.currentTime = Math.max(0, st(i) - pre(i));
  if (cal) pick(i, false);
  start(); draw(true); marks();
}
const start = () => { const f = sound(), p = au.play(); if (p) p.catch(e => { if (e.name !== 'AbortError' && f === sound()) toast('無法播放：' + sound()); }); };
const toggle = () => play ? (play.on ? playStop() : playFrom(play.r)) : au.paused ? start() : au.pause();
function step(d) {
  if (play) { const k = takeNow(), x = play.takes[k]; playTake(d > 0 ? (k + 1) % Math.max(1, play.takes.length) : x && playAt() > x.b + 0.5 ? k : k - 1); return; }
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
function label() { if (play && play.solo) { $('#pname').textContent = '自己'; $('#part').classList.add('on'); return; } $('#pname').textContent = PARTS[part()][0]; $('#part').classList.toggle('on', part() !== 'all'); }

/* ---------- 主迴圈 ---------- */
function tick() {
  if (!song) return;
  stamp(); listen();
  const t = au.currentTime;
  if (hold && (t >= hold.until || t < hold.until - 1.5)) hold = null;
  if (rep && !au.paused && !hold) {
    const end = L[rep.b].e + tail(rep.b);
    if (t >= end || t < st(rep.a) - 1) { playRep(); return; }
  }
  const i = hold ? hold.i : Math.min(at(t), rep && !au.paused ? rep.b : L.length);      // 循環時不會閃到下一句
  if (i !== cur) { cur = i; marks(); }
  draw(); ball(); picture(); progress();
}
function playRep() { const a = rep.a; cur = a; hold = { i: a, until: st(a) }; au.currentTime = Math.max(0, st(a) - pre(a)); start(); draw(true); marks(); }
let raf = 0;
let calmAt = 0;                                            // 停下來之後還要再聽一下，最後一個字的聲音才算得到
function loopTick() {
  if (play && play.on) { if (playAt() >= play.len - 0.03) { playStop(); play.r = 0; } else follow(); }
  tick(); if (cal) wave();
  if (going() || rec || mic && secs() < calmAt) raf = requestAnimationFrame(loopTick);
}
au.addEventListener('play', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(loopTick); pp(); });
au.addEventListener('pause', () => { calmAt = secs() + opt.lag + 0.3; pp(); tick(); });
['seeking', 'ratechange'].forEach(n => au.addEventListener(n, () => stamp()));
au.addEventListener('timeupdate', tick);          // 視窗切到背景時，靠這個維持循環
au.addEventListener('seeked', () => { tick(); if (cal) wave(); });
au.addEventListener('loadedmetadata', progress);
au.addEventListener('ended', () => {
  if (play) return;
  if (rec) { stopRec(); return; }
  if (chart && mic && !rep && marksOf.length) { setTimeout(() => { settle(0.05); report(); }, 300 + opt.lag * 1000); return; }       // 有在唱的話，唱完先看分數，不自動重播
  if (rep) playRep(); else if (opt.loop) { au.currentTime = 0; start(); } });
au.addEventListener('error', () => {
  if (!song) return;
  toast('找不到音檔：' + sound().replace('../', '') + (part() === 'all' ? '' : '。先改播原曲。'));
  if (part() !== 'all') { const go = wantPlay || !au.paused; lost.add(sound()); swap(go); }
});

/* ---------- 歌詞畫法 ----------
   中文歌只有一行中文：不管日文、羅馬拼音、翻譯怎麼設定，都直接顯示歌詞，換回日文歌就照原本的設定。 */
const han = () => !!song && song.lang === 'zh', jpNow = () => han() ? 'hira' : opt.jp, romaNow = () => !han() && opt.roma !== 'off', zhNow = () => opt.zh && !han();
const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const tint = r => esc(r).replace(/([^aiueo]*)([aiueo]?)/gi, (m, a, b) => (a ? (/[a-z]/i.test(a) ? `<s>${a}</s>` : a) : '') + (b ? `<u>${b}</u>` : ''));
const ro = r => opt.roma === 'col' ? tint(r) : esc(r);
const romaLine = l => l.k.map(w => w.map(x => `<span class="q">${ro(x[1] || x[0])}</span>`).join('-')).join(' ');
function kanaHTML(l, k, r) {
  return '<span class="ln">' + l.k.map(w => '<span class="wd">' + w.map(([a, b]) => `<span class="k"><b>${esc(k ? kata(a) : a)}</b>${r ? `<i>${ro(b)}</i>` : ''}</span>`).join('') + '</span>').join('') + '</span>';
}
const voiced = c => /[a-z0-9'ぁ-ゖァ-ヺーゝゞヽヾ一-龯々〆]/i.test(c);          // 有聲音的字（標點和空格沒有）
function jpHTML(l) {
  const r = romaNow(), show = jpNow();
  if (show === 'none') return r ? `<div class="rl solo">${romaLine(l)}</div>` : '';
  if (show === 'kanji') return '<span class="or">' + `<span>${l.o.map(([a, b]) => b ? `<ruby class="c" data-n="${b.length}">${esc(a)}<rt>${esc(b)}</rt></ruby>` : [...a].map(c => `<span${voiced(c) ? ' class="c"' : ''}>${esc(c)}</span>`).join('')).join('')}</span></span>` + (r ? `<div class="rl">${romaLine(l)}</div>` : '');
  return kanaHTML(l, show === 'kata', r);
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
  const Z = zhNow() && (zh || (opt.sing && main)) ? `<div class="zhl${zh ? '' : ' dimm'}">${zh ? esc(zh.z) : '<span>' + esc(main.z) + '</span>'}</div>` : '';
  $('[data-slot=zh]').innerHTML = zhNow() && zh ? esc(zh.z) : '';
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
    if (chart) player.style.setProperty('--ph', Math.round(px * 1.5) + 'px');                      // 音階圖的高度＝日文字高的 1.5 倍
    $$('.big1', stage).forEach(e => set(e, px, room));
    $$('.big2', stage).forEach(e => set(e, px * 0.76, room));
    $$('.zhl', stage).forEach(e => { e.style.fontSize = Math.max(16, px * 0.76 * Math.min(1, 30 / Math.max(1, e.textContent.length))) + 'px'; });
  };
  stage.classList.remove('snug'); lay(base);
  // 字很大時，上方中文和下方日文可能疊在一起：縮到剛好放得下
  const crowded = () => {
    const low = $('#capb').firstElementChild, up = $('.cap.t .box');
    if (!low || opt.split) return false;
    const top = opt.focus || !up.textContent ? (chart ? $('#pitc').getBoundingClientRect().bottom : player.getBoundingClientRect().top) : up.getBoundingClientRect().bottom;
    return low.getBoundingClientRect().top < top + 6;
  };
  if (chart && crowded()) stage.classList.add('snug');                                            // 塞不下：先縮行距，真的不行才縮字
  for (let px = base * 0.94; px > 17 && crowded(); px *= 0.94) lay(px);
  // 寬螢幕的分離式：先留好高度，換句時版面才不會上下跳
  const jp = (jpNow() === 'none' ? 0 : jpNow() === 'kanji' ? 2.1 : 1.25) + (romaNow() ? 0.8 : 0);
  $('#sep').style.minHeight = broad && opt.split ? Math.round(48 + (opt.dot === 'off' ? 0 : base * 0.4) + jp * base + (zhNow() ? 8 + base * 1.07 : 0) + (opt.sing ? 24 + jp * base * 0.76 : 0)) + 'px' : '';
  $$('.ball', stage).forEach(e => e.remove()); measure();
  picture();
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
  const d = play ? play.len : dur(), t = play ? playAt() : au.currentTime;
  $('#bar i').style.width = clamp(t / d * 100, 0, 100) + '%';
  const s = mmss(t) + ' / ' + mmss(d); if ($('#time').textContent !== s) $('#time').textContent = s;
  $('#bar').setAttribute('aria-valuemax', Math.round(d)); $('#bar').setAttribute('aria-valuenow', Math.round(t)); $('#bar').setAttribute('aria-valuetext', mmss(t));
  $('#big').hidden = going() || t > 0.05;
}
function pp() { const on = going(); $('#pp').innerHTML = S(on ? I.pause : I.play, 26); $('#cplay').innerHTML = S(on ? I.pause : I.play, 22); $('#big').hidden = on || (play ? play.r : au.currentTime) > 0.05; }

/* ---------- 歌詞清單 ---------- */
function drawList() {
  const col = opt.roma === 'col';
  list.innerHTML = L.map((l, i) => `<div class="li" data-i="${i}"><button class="no" aria-label="播放第 ${i + 1} 句">${i + 1}</button><div class="tx${col ? ' col' : ''}">${opt.lo && orig(l) !== l.z ? `<div class="oo">${esc(orig(l))}</div>` : ''}${kanaHTML(l, !han() && opt.jp === 'kata', !han() && opt.lr)}${opt.lz && !han() ? `<div class="zh">${esc(l.z)}</div>` : ''}</div><div class="tm">${mmss(l.s)}</div><button class="dots" aria-label="第 ${i + 1} 句的選單">${S(I.dots, 28)}</button></div>`).join('');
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
    { h: S(I.rep, 22) + '重覆這句', off: !!play, f: () => { rep = { a: i, b: i }; playLine(i); } },
    { h: S(I.play, 22) + '播放這句', f: () => { if (rep && (i < rep.a || i > rep.b)) rep = null; playLine(i); } },
    { h: S(I.pause, 22) + '暫停', f: () => play ? playStop() : au.pause() }]);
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
    if ('v' in x) { b.classList.add('ck'); b.classList.toggle('v', x.v); if (x.tick) { b.classList.add('tickbox'); b.setAttribute('role', 'menuitemcheckbox'); b.setAttribute('aria-checked', x.v); } }
    b.disabled = !!x.off;
    b.onclick = () => { closeMenu(); x.f(); }; pop.append(b);
  });
  (document.fullscreenElement || document.body).append(pop); placeMenu();
  const v = $('.v', pop); if (v) v.scrollIntoView({ block: 'nearest' });
}
function placeMenu() {
  const r = pop.anchor.getBoundingClientRect(), h = pop.offsetHeight, w = pop.offsetWidth;
  pop.style.left = clamp(r.left, 8, innerWidth - w - 8) + 'px';
  pop.style.top = (r.bottom + 4 + h <= innerHeight ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + 'px';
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
  c('#mjp', 'on', opt.jp !== 'none'); c('#mro', 'on', opt.roma !== 'off'); c('#mzh', 'on', opt.zh); c('#sing', 'on', opt.sing); c('#focus', 'on', opt.focus); c('#dot', 'on', opt.dot !== 'off'); stage.classList.toggle('dotted', opt.dot !== 'off'); c('#lead', 'on', opt.lead > 0); c('#oct', 'on', opt.oct); $('#oct').setAttribute('aria-pressed', opt.oct);
  c('#s0', 's', !opt.split); c('#s1', 's', opt.split); c('#w0', 's', opt.view === '16'); c('#w1', 's', opt.view === '21'); c('#w2', 's', opt.view === 'full'); c('#tips', 'y', opt.tips); c('#loop', 'on', opt.loop);
  $$('.tabs [data-t]').forEach(b => b.classList.toggle('a', opt[b.dataset.t])); $('#cal').classList.toggle('a', cal);
  stage.classList.toggle('han', han()); list.classList.toggle('han', han());
  $$('#mjp,#mro,#mzh,.tabs [data-t^=l]').forEach(b => { b.disabled = han(); });                      // 中文歌用不到這幾個
  $('#fs').textContent = (opt.size > 0 ? '+' : '') + opt.size; $('#rate').textContent = opt.rate + 'x';
  if (!play) { au.playbackRate = opt.rate; au.defaultPlaybackRate = opt.rate; } else $('#rate').textContent = '照錄音';
  au.volume = play && play.solo ? 0 : opt.vol; $('#vol').value = au.muted ? 0 : opt.vol; $('#mute').innerHTML = S(au.muted || !opt.vol ? I.mute : I.vol, 26);
  if (listToo) drawList();
  draw(true);
}
const click = (id, f) => $(id).addEventListener('click', e => { f(e); if (!e.currentTarget.matches(':focus-visible')) e.currentTarget.blur(); });
const choose = (k, listToo) => ([v, h]) => ({ h, v: opt[k] === v, f: () => { opt[k] = v; apply(listToo); } });
click('#mjp', () => menu($('#mjp'), [['hira', '全平假名'], ['kata', '全片假名'], ['kanji', '漢字原文加假名'], ['none', '不顯示日文']].map(choose('jp', true))));
click('#mro', () => menu($('#mro'), [['on', '顯示羅馬拼音'], ['col', '母音紅、子音藍'], ['off', '不顯示羅馬拼音']].map(choose('roma', true))));
click('#mzh', () => menu($('#mzh'), [[true, '顯示中文翻譯'], [false, '不顯示中文翻譯']].map(choose('zh'))));
click('#part', () => menu($('#part'), [...Object.keys(PARTS).map(p => ({ h: PARTS[p][1], v: p === part() && !(play && play.solo), off: !has(p), f: () => { if (play && play.solo) { play.solo = false; apply(); label(); } if (p === part()) return; opt.part = p; save(); swap(!au.paused); } })),
  ...(play ? [{ h: '只聽自己的聲音', v: play.solo, f: () => { play.solo = true; apply(); label(); } }] : []),
  ...(Object.keys(PARTS).every(has) ? [] : [{ title: '這首的檔案還不完整，請執行「更新歌曲.bat」' }])]));
click('#lead', () => menu($('#lead'), [[0, '預設'], ...[0.2, 0.4, 0.6, 0.8, 1].map(x => [x, `字幕提早 ${x.toFixed(1)} 秒`])].map(choose('lead'))));
click('#rate', () => play ? toast('回放時，速度和錄音當時一樣。') : menu($('#rate'), [2, 1.75, 1.5, 1.33, 1.25, 1.2, 1.15, 1.1, 1.05, 1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.66, 0.5, 0.25].map(x => [x, x + 'x']).map(choose('rate')), true));
click('#first', () => play ? playTake(0) : playLine(rep && rep.a !== rep.b ? rep.a : 0)); click('#prev', () => step(-1)); click('#again', () => play ? playTake(takeNow()) : playLine(Math.max(cur, 0))); click('#next', () => step(1));
click('#sing', () => { opt.sing = !opt.sing; apply(); });
click('#dot', () => menu($('#dot'), [['dot', '移動圓點'], ['both', '移動圓點，唱過的字變色'], ['off', '不顯示']].map(choose('dot'))));
click('#oct', () => { opt.oct = !opt.oct; apply(); points(); picture(); toast(opt.oct ? '八度調整：開。整句比原唱高或低八度，也算唱對。' : '八度調整：關。要和原唱一樣高才算唱對。'); });
click('#pit', () => setChart(!chart)); click('#pts', report); click('#view', report); click('#redo', () => wipe());
click('#rec', () => rec ? stopRec() : startRec()); click('#replay', backMenu);
click('#lag', () => menu($('#lag'), [{ title: '你的聲音慢幾秒（麥克風和耳機的延遲）' },
  { h: '自動對齊（照剛才唱的）', f: () => { const v = guess(); v === null ? toast('唱得還不夠多。請打開音階圖，跟著唱三句以上，再按一次。') : v < 0 ? toast('你唱的和原唱差太多，找不出慢了幾秒。請挑一首熟的歌，跟著唱三句，再按一次。') : setLag(v); } },
  ...[0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5].map(x => ({ h: x.toFixed(2) + ' 秒', v: Math.abs((play ? play.lag : opt.lag) - x) < 0.005, f: () => setLag(x) })),
  { title: '沒有戴耳機、用喇叭播放時' },
  { h: '檢查麥克風有沒有收到喇叭聲', v: opt.spk, tick: true, f: () => { opt.spk = !opt.spk; dry(); save(); points(); toast(opt.spk ? '喇叭聲檢查：開。麥克風收到喇叭的聲音時，會提醒你分數不準。' : '喇叭聲檢查：關。'); } }], true));
click('#focus', () => { opt.focus = !opt.focus; if (opt.focus) opt.split = false; apply(); });
click('#full', () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen().catch(() => toast('這個瀏覽器不能切換全螢幕')));
document.addEventListener('fullscreenchange', () => { closeMenu(); const f = !!document.fullscreenElement; $('#full').innerHTML = S(f ? I.unfull : I.full); $('#full').dataset.tip = f ? '結束全螢幕' : '全螢幕'; setTimeout(fit, 60); });
click('#fm', () => { opt.size = Math.max(-6, opt.size - 1); apply(); }); click('#fp', () => { opt.size = Math.min(10, opt.size + 1); apply(); });
click('#tips', () => { opt.tips = !opt.tips; apply(); });
click('#s0', () => { opt.split = false; apply(); }); click('#s1', () => { opt.split = true; opt.focus = false; apply(); });
[['#w0', '16'], ['#w1', '21'], ['#w2', 'full']].forEach(([id, v]) => click(id, () => { opt.view = v; apply(); }));
click('#loop', () => { opt.loop = !opt.loop; apply(); }); click('#pp', toggle); click('#mute', () => { opt.mute = au.muted = !au.muted; apply(); });
$('#vol').addEventListener('input', e => { opt.vol = +e.target.value; opt.mute = au.muted = false; apply(); });
$$('.tabs [data-t]').forEach(b => b.addEventListener('click', () => { opt[b.dataset.t] = !opt[b.dataset.t]; if (cal) showCal(false); apply(true); b.blur(); }));
player.addEventListener('click', e => { if (!e.target.closest('.ctl')) toggle(); });

const bar = $('#bar'); let drag = false;
const seekTo = e => { const r = bar.getBoundingClientRect(); const f = clamp((e.clientX - r.left) / r.width, 0, 1); hold = null; if (play) { if (play.on) playFrom(f * play.len); else { play.r = f * play.len; follow(true); } } else au.currentTime = f * dur(); tick(); };
bar.addEventListener('pointerdown', e => { drag = true; bar.setPointerCapture(e.pointerId); seekTo(e); });
bar.addEventListener('pointermove', e => { if (drag) seekTo(e); });
['pointerup', 'pointercancel'].forEach(n => bar.addEventListener(n, () => { drag = false; }));

/* ---------- AB 段循環 ---------- */
const ab = $('#ab');
click('#rep', () => {
  if (play) { toast('回放時不能設定循環。要再聽一次，請按「重播目前這句」。'); return; }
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
  if (rec) stopRec(); if (play) endPlay();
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
  check(); pit = V.bytes(song.pitch); prep(); clean();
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
  const items = [], heads = []; let a = '';
  SONGS.forEach(s => { if (s.artist !== a) { a = s.artist; items.push({ title: a }); heads.push(s); } items.push({ h: esc(s.title), v: s === song, f: () => load(s.id) }); });
  menu($('#songs'), items); if (!pop) return;
  // 上面固定：日文歌／中文歌、歌手（點了跳過去）；下面才是可以捲動的歌名
  const top = document.createElement('div'), sc = document.createElement('div'), n = z => SONGS.filter(s => !!s.lang === z).length;
  top.className = 'pick'; sc.className = 'sc'; pop.classList.add('songs'); sc.append(...pop.childNodes); pop.append(top, sc);
  const btn = (t, row, f) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; row.append(b); return b; };
  const row = c => { const d = document.createElement('div'); d.className = c; top.append(d); return d; };
  const langs = row('langs'), who = row('who'), h4 = $$('h4', sc);
  const jump = i => { sc.scrollTop = h4[i].nextElementSibling.offsetTop - h4[i].offsetHeight; };
  const chips = heads.map((s, i) => btn(s.artist, who, () => jump(i)));
  const show = z => {
    let on = false, i = -1;
    [...sc.children].forEach(e => { if (e.tagName === 'H4') on = !!heads[++i].lang === z; e.hidden = !on; });
    chips.forEach((b, j) => { b.hidden = !!heads[j].lang !== z; });
    tabs.forEach(b => { const v = b.zh === z; b.classList.toggle('s', v); b.setAttribute('aria-pressed', v); });
    sc.scrollTop = 0; placeMenu();
  };
  const tabs = [false, true].map(z => { const b = btn((z ? '中文歌 ' : '日文歌 ') + n(z) + ' 首', langs, () => show(z)); b.zh = z; return b; });
  langs.hidden = !n(true) || !n(false); show(han());
  const v = $('.v', sc); sc.scrollTop = v.offsetTop - (sc.clientHeight - v.offsetHeight) / 2;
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
click('#cal', () => { if (play) endPlay(); showCal(!cal); });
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
  check(); remember(); prep(); shown = ''; cells(); info(); marks(); wave(); ball(); picture();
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
let home = null;                                           // 選過的資料夾，下次開網頁也記得
/* 選到歌手資料夾，或它的上一層都可以。裡面要找得到這首歌原本的字幕檔，才不會存錯地方。 */
async function folder(s) {
  const has = d => d.getFileHandle(s.srt).then(() => true, () => false);
  const look = async d => { if (await has(d)) return d; const k = await d.getDirectoryHandle(s.artist).catch(() => null); return k && await has(k) ? k : null; };
  home = home || await known('home', true);
  let d = home && await look(home);
  if (!d) { toast(`請選「${s.artist}」資料夾，或它的上一層。`); home = await showDirectoryPicker({ id: 'sing', mode: 'readwrite', startIn: 'documents' }); d = await look(home); }
  if (!d) { home = null; throw new Error(`這個資料夾裡找不到「${s.srt}」。請選「${s.artist}」資料夾，再存一次。`); }
  await idb(s => s.put(home, 'home')).catch(() => {});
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

/* ---------- 音階圖、打分數、錄音 ----------
   chart：音階圖開著；mic：麥克風；rec：正在錄音；play：正在回放。
   lag：麥克風的聲音慢幾秒。你在歌曲第 T 秒唱的，電腦在 T+lag 秒才收到，所以都往前推 lag 秒再比對。 */
const V = window.Voice, HOP = V.HOP;
const BACK = 3, SPAN = 12, FILE_LATE = 0.05;               // 圖的左邊 3 秒是前一句，右邊 12 秒是這一句；錄音檔比即時的聲音固定晚 0.05 秒
let chart = false, mic = null, rec = null, play = null, asking = false;
let pit = new Uint8Array(0), notes = [], mine = new Float32Array(0), want = new Float32Array(0), scale = 16;
let marksOf = [], lastLine = -1;                           // 每句的分數 [八度調整關, 八度調整開]，切換時不用重唱
let lastOct = 0, octSays = 0;                              // 上一句差幾個八度（半音數）；連續幾句是因為差八度才沒分數
let run = null, past = [], raw = [], still = 0;            // run：連續唱下去的一段；past：最近的播放位置；raw：最近聽到的音高
const secs = () => performance.now() / 1000;
const going = () => play ? play.on : !au.paused;

/* 麥克風有沒有收到喇叭的聲音（opt.spk 勾選時才檢查，預設不勾選；只提醒，不會改變收到的聲音）：
   1. 沒有人唱的地方（前奏、間奏），播放時比暫停時吵很多，而且聽起來是音樂（一直都有清楚音高的是人在哼，不算）；
   2. 音高和原唱幾乎一模一樣。真人唱同一首歌，相差 0.2 個半音以內的時間不到一半，喇叭放出來的原唱超過六成。
      喇叭的聲音慢多久不一定，所以前後 0.1 秒各試一次（tight 有 11 格）。 */
let idle = [], noisy = [], hums = 0, tight = new Uint32Array(12), leak = false, rest = new Uint8Array(0);
const dry = () => { noisy = []; hums = 0; tight.fill(0); leak = false; };
function leaking(w, pos, m) {
  if (leak || !opt.spk) return;
  const now = V.loud(mic.buf);
  if (au.paused || pos === null) return;
  const k = Math.floor(pos / HOP);
  if (rest[k]) { noisy.push(now); hums += m > 0; } else if (m && pit[k] > 1) { tight[11]++; for (let j = 0; j < 11; j++) if (Math.abs(m - V.midi(pit[k + j - 5])) < 0.2) tight[j]++; }
  if (noisy.length > 120 && noisy.length % 20 === 0 && hums < noisy.length * 0.8) leak = V.med(noisy) > Math.max(0.004, 3 * (idle.length > 3 ? V.med(idle) : 0.003));
  if (tight[11] > 400 && Math.max(...tight.subarray(0, 11)) > tight[11] * 0.6) leak = true;
  if (leak) { points(); toast('麥克風收到喇叭的聲音，就算不開口也會有分數。請戴耳機，再按「重新計分」。'); }
}

/* 暫停的時候，房間本來有多吵 */
function quiet() { if (!opt.spk || !mic || !au.paused || play || secs() < calmAt + 0.3) return; mic.an.getFloatTimeDomainData(mic.buf); idle.push(V.loud(mic.buf)); if (idle.length > 40) idle.shift(); }

/* 從主唱的音高算出每個字的橫條。校正過時間之後要重算。 */
function prep() {
  notes = L.map((l, i) => V.lineNotes(pit, l, i + 1 < L.length ? Math.min(l.e + 0.3, L[i + 1].s + (L[i + 1].c ? L[i + 1].c[0] : 0)) : l.e + 0.5));
  want = new Float32Array(Math.ceil((dur() + 2) / HOP)); if (mine.length !== want.length) mine = new Float32Array(want.length);
  notes.flat().forEach(c => c.notes.forEach(n => want.fill(n.m, Math.round(n.a / HOP), Math.round(n.b / HOP))));
  rest = new Uint8Array(pit.length); for (let k = 0, last = -99; k < pit.length; k++) { if (pit[k]) last = k; rest[k] = k - last > 25 ? 1 : 0; }
  for (let k = pit.length - 1, next = pit.length + 99; k >= 0; k--) { if (pit[k]) next = k; if (next - k <= 25) rest[k] = 0; }
  notes.forEach(cs => { const ok = cs.filter(c => c.b), m = cs.flatMap(c => c.notes.map(n => n.m)); cs.from = ok.length ? ok[0].a : 0; cs.to = ok.length ? ok[ok.length - 1].b : 0; cs.n = cs.filter(c => c.ok).length; cs.lo = Math.min(...m); cs.hi = Math.max(...m); });
}
function clean() { mine.fill(0); marksOf = []; run = null; past = []; raw = []; still = 0; lastLine = -1; lastOct = octSays = 0; dry(); points(); }

/* ----- 麥克風 ----- */
async function openMic() {
  if (mic) return true;
  if (!navigator.mediaDevices) { toast('這個瀏覽器不能使用麥克風，請改用 Chrome 或 Edge。'); return false; }
  if (asking) return false;
  asking = true;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const ctx = sing(), an = ctx.createAnalyser(); an.fftSize = 2048;
    const src = ctx.createMediaStreamSource(s); src.connect(an);
    mic = { s, an, src, buf: new Float32Array(2048), rate: ctx.sampleRate }; still = 0; past = []; raw = []; idle = []; mic.tick = setInterval(quiet, 200);
    s.getAudioTracks()[0].onended = () => { if (mic && mic.s === s) { clearInterval(mic.tick); mic = null; toast('麥克風已經中斷。'); points(); } };
    return true;
  } catch (e) {
    toast(e.name === 'NotAllowedError' ? '沒有允許使用麥克風，所以只顯示主唱的音階。要比對的話，請關掉音階圖再打開一次，然後按「允許」。' : e.name === 'NotFoundError' ? '找不到麥克風，請先接上再試一次。' : '麥克風不能用：' + e.message);
    return false;
  } finally { asking = false; }
}
function closeMic() { if (!mic || chart || rec) return; clearInterval(mic.tick); mic.src.disconnect(); mic.s.getTracks().forEach(t => t.stop()); mic = null; }
let actx = null; const sing = () => { actx = actx || new AudioContext(); if (actx.state === 'suspended') actx.resume(); return actx; };
['pointerdown', 'keydown'].forEach(n => addEventListener(n, () => { if (actx) sing(); }, true));      // 一開網頁就打開音階圖時，瀏覽器要等你按第一下才肯開始聽

/* ----- 比對與打分數 -----
   每一格畫面呼叫一次。pos：這個聲音是歌曲第幾秒唱的（null＝那時沒有在播放）；m：音高，0＝沒聲音。 */
function feed(pos, m) {
  if (pos === null) return;
  if (!run || pos < run.t - 0.02 || pos > run.t + 0.6) {   // 跳句了：新的一段
    settle(0.02);
    run = { t: pos, next: notes.findIndex(c => c.n && c.from >= pos - 0.05) }; if (run.next < 0) run.next = L.length;
    mine.fill(0, Math.max(0, Math.floor(pos / HOP)));
  }
  mine.fill(m, Math.floor(run.t / HOP), Math.max(Math.floor(run.t / HOP), Math.floor(pos / HOP) + 1)); run.t = Math.max(run.t, pos);
  settle(-0.12);
}
/* 唱完的句子就算分。一句從頭到尾唱過才算；整句都沒出聲的不算。 */
function settle(early) {
  while (run && run.next < L.length && (!notes[run.next].n || run.t >= notes[run.next].to - early)) {
    const i = run.next++, cs = notes[i]; if (!cs.n) continue;
    const o = V.octave(cs, mine); if (o !== null) lastOct = o;
    const r = [V.scoreLine(cs, mine), V.scoreLine(cs, mine, lastOct)]; if (r[0].len / r[0].n < 0.05) continue;
    marksOf[i] = r; lastLine = i; points(true);
    if (!opt.oct && !leak && r[1].all - r[0].all > r[0].n * 0.4 && ++octSays === 2) toast(`你唱得比原唱${lastOct < 0 ? '低' : '高'}八度，其他都對。要算唱對的話，請按「八度」。`);
  }
}
function listen() {
  if (play) {
    const r = playAt(); if (!play.on) return;
    const p = V.at(play.segs, r - play.lag), m = V.midi(play.tone[Math.floor(r / HOP)]);
    feed(p.v ? p.t : null, m); return;
  }
  if (!mic) return;
  const w = secs(); mic.an.getFloatTimeDomainData(mic.buf); const m = V.hear(mic.buf, mic.rate);
  past.push([w, au.paused || au.seeking ? null : au.currentTime]); raw.push([w, m]);
  if (past.length > 14000) { past.splice(0, 4000); raw.splice(0, 4000); }
  if (rec) { const k = Math.floor((w - rec.t0 + FILE_LATE) / HOP); if (k >= 0) { while (rec.tone.length <= k) rec.tone.push(rec.last || 0); rec.tone[k] = rec.last = V.code(m); } }
  if (!au.paused) { const was = still; still = m ? 0 : still + (past.length > 1 ? Math.min(0.1, w - past[past.length - 2][0]) : 0); if ((was > 8) !== (still > 8)) points(); }
  const pos = before(w - opt.lag); leaking(w, pos, m); feed(pos, m);
}
/* 時刻 w 的時候，歌曲播到第幾秒 */
function before(w) {
  let a = 0, b = past.length - 1; if (b < 0 || past[0][0] > w) return null;
  while (a < b) { const m = (a + b + 1) >> 1; if (past[m][0] <= w) a = m; else b = m - 1; }
  const p = past[a], q = past[a + 1]; if (p[1] === null) return null;
  const d = w - p[0]; return d > 0.5 ? null : q && q[1] !== null && q[1] >= p[1] && q[1] - p[1] < 1 ? p[1] + (q[1] - p[1]) * d / (q[0] - p[0]) : p[1] + d * au.playbackRate;
}
/* 自動對齊：試各種延遲，找你唱的和主唱最合的那一個。唱得不夠多是 null；唱的和原唱差太多、看不出來是 -1。 */
function guess() {
  const got = play ? [...play.tone].map((v, k) => [k * HOP, V.midi(v)]).filter((x, k) => k % 2 === 0) : raw;
  if (got.filter(x => x[1]).length < (play ? 150 : 300)) return null;
  let best = null;
  for (let lag = 0; lag <= 0.601; lag += 0.02) {
    let s = 0, both = 0, same = 0; const pair = [];
    for (const [w, m] of got) {
      const p = play ? V.at(play.segs, w - lag) : null, t = play ? (p.v ? p.t : null) : before(w - lag); if (t === null) continue;
      const g = want[Math.floor(t / HOP)] || 0; if (g && m) pair.push(m - g); else s += g || m ? -0.4 : 0.2;
    }
    const o = pair.length ? 12 * Math.round(V.med(pair) / 12) : 0; for (const d of pair) { both++; if (Math.abs(d - o) < 0.8) same++; }
    s += same - 0.4 * (both - same); if (!best || s > best.s) best = { lag: Math.round(lag * 100) / 100, s, good: both > 100 && same > both * 0.4 };
  }
  return best.good ? best.lag : -1;
}
function setLag(v) { v = clamp(Math.round(v * 100) / 100, 0, 1); if (play) play.lag = v; opt.lag = v; save(); run = null; if (play && play.on) playFrom(playAt()); toast(`對齊：你的聲音往前移 ${v.toFixed(2)} 秒。`); }

/* ----- 畫音階圖 ----- */
/* 現在該顯示哪一頁：回傳 {i 第幾句, a 圖的左邊是第幾秒} */
function page(t) {
  let i = hold ? hold.i : -1;
  if (i < 0) while (i + 1 < L.length && t >= clamp(i < 0 ? 0 : (notes[i].to || L[i].e) + 0.1, L[i + 1].s - BACK, L[i + 1].s)) i++;      // 前一句唱完就先翻頁，才來得及看
  i = Math.max(i, cur, 0);
  const last = Math.max(0, Math.floor(((notes[i].to || L[i].e) - L[i].s - 0.2) / SPAN));
  return { i, a: L[i].s - BACK + SPAN * clamp(Math.floor((t - L[i].s) / SPAN), 0, last) };       // 超過 12 秒的長句，唱到右邊就翻到後半段
}
function picture() {
  if (!chart) return;
  const [g, w, h] = sheet($('#pitc')), t = au.currentTime, { i, a } = page(t), all = BACK + SPAN, x = s => (s - a) / all * w, me = notes[i] || [];
  let lo = isFinite(me.lo) ? me.lo : 60, hi = isFinite(me.hi) ? me.hi : 72;
  const side = notes.filter((c, k) => k !== i && c.n && c.to > a && c.from < a + all), room = Math.max(0, 20 - hi + lo), dn = Math.max(0, lo - Math.min(...side.map(c => c.lo))), up = Math.max(0, Math.max(...side.map(c => c.hi)) - hi), cut = Math.min(1, room / (dn + up || 1));
  if (side.length) { lo -= dn * cut; hi += up * cut; }                                            // 前後句也盡量放進來，但這一句優先
  const tall = Math.max(16, hi - lo + 3), mid = (lo + hi) / 2, step = h / tall, y = m => h / 2 - (m - mid) * step;
  g.fillStyle = 'rgba(20,22,40,.72)'; g.fillRect(0, 0, w, h);
  const s = L[i].s, e = i + 1 < L.length ? L[i + 1].s : L[i].e;
  g.fillStyle = 'rgba(150,170,255,.16)'; g.fillRect(x(s), 0, x(e) - x(s), h);
  g.fillStyle = 'rgba(255,255,255,.2)'; for (let m = Math.ceil((mid - tall / 2) / 2) * 2; m < mid + tall / 2; m += 2) g.fillRect(0, Math.round(y(m)), w, 1);
  if (t > a) { g.fillStyle = 'rgba(120,200,255,.2)'; const p = Math.max(x(s), 0); if (x(t) > p) g.fillRect(p, 0, Math.min(x(t), x(e)) - p, h); }
  const thick = clamp(step * 1.15, 3.5, 9);
  notes.forEach((cs, k) => {
    if (!cs.n || cs.to < a || cs.from > a + all) return;
    g.globalAlpha = k === i ? 1 : 0.5;
    cs.forEach(c => c.notes.forEach((n, j) => {
      const l = x(n.a) + (j ? 0 : 0.75), r = x(n.b) - (j < c.notes.length - 1 ? 0 : 0.75); if (r < 0 || l > w) return;
      g.fillStyle = '#16171c'; g.strokeStyle = '#ffe14d'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(l, y(n.m) - thick / 2, Math.max(2, r - l), thick, 1.5); g.fill(); g.stroke();
    }));
  });
  g.globalAlpha = 1;
  // 你的聲音：對的是綠色，差一個半音以上是橘色，原唱沒有音高可以比的地方是灰色。超出圖的範圍，就在邊邊畫三角形
  const f0 = Math.max(0, Math.floor(a / HOP)), f1 = Math.min(mine.length, Math.ceil((a + all) / HOP)); let py = null, line = Math.max(0, L.findIndex(l => l.e > a)), out = 0;
  const move = k => opt.oct ? V.octave(notes[k], mine) ?? lastOct : 0; let sh = move(line);
  for (let k = f0; k < f1; k++) {
    const m = mine[k]; if (!m) { py = null; continue; }
    if (line + 1 < L.length && k * HOP >= L[line + 1].s - 0.05) { while (line + 1 < L.length && k * HOP >= L[line + 1].s - 0.05) line++; sh = move(line); }
    const to = want[k] || want[k - 5] || want[k + 5] || 0, v = m - sh, yy = y(v), x0 = x(k * HOP);
    g.fillStyle = !to ? '#aab0cc' : Math.abs(v - to) < 0.5 ? '#74ff7a' : '#ff9a4d';
    if (yy < 1 || yy > h - 1) { py = null; if (x0 >= out) { const u = yy < 1, e0 = u ? 1 : h - 1, e1 = u ? 9 : h - 9; g.beginPath(); g.moveTo(x0 + 5, e0); g.lineTo(x0, e1); g.lineTo(x0 + 10, e1); g.fill(); out = x0 + 12; } continue; }
    const top = py === null || Math.abs(py - yy) > step * 4 ? yy : Math.min(py, yy), bot = top === yy && py !== null && Math.abs(py - yy) <= step * 4 ? Math.max(py, yy) : yy;
    g.fillRect(x0, top - 1.5, Math.max(1.5, w * HOP / all + 0.5), bot - top + 3); py = yy;
  }
  g.fillStyle = 'rgba(255,255,255,.85)'; for (const q of [s, e]) if (q > a && q < a + all) g.fillRect(Math.round(x(q)), 0, 1.5, h);
  if (t >= a && t <= a + all) { g.fillStyle = '#fff'; g.fillRect(x(t) - 1, 0, 2, h); }
  if (!pit.length || !notes.some(c => c.n)) { g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText('這首歌還沒有主唱的音階。請執行「更新歌曲.bat」。', 14, h / 2 + 6); }
}
async function setChart(on) {
  chart = opt.chart = on; save(); stage.classList.toggle('charted', on); $('#pit').classList.toggle('on', on); $('#pit').setAttribute('aria-pressed', on); fit();
  if (on && !play) await openMic();
  closeMic();                                              // 音階圖關著就不用麥克風；問能不能用的時候又關掉，也是一樣
  points(); picture();
}

/* ----- 分數 ----- */
/* 85 分以上綠、75 分以上黃、60 分以上橘，不到 60 分紅。用畫面上看到的整數來分。 */
const shade = n => 's' + (n >= 85 ? 1 : n >= 75 ? 2 : n >= 60 ? 3 : 4), mark10 = n => `<b class="${shade(n)}">${n}</b>`;
const markOf = i => marksOf[i] && marksOf[i][opt.oct ? 1 : 0], sum = () => V.total(marksOf.map((_, i) => markOf(i)));
function points(flash) {
  const b = $('#pts'), t = sum(), live = chart || rec || play, one = markOf(lastLine);
  $('#redo').hidden = $('#view').hidden = !live || !t.lines; stage.classList.toggle('scored', !$('#view').hidden);
  b.hidden = !live || !(t.lines || rec || mic && (leak || still > 8)); if (b.hidden) return;
  b.innerHTML = (rec ? '<i class="dotr"></i><span class="rt">錄音中</span>' : '') + (!play && mic && leak ? '<span class="warn">麥克風收到喇叭聲</span>' : !play && mic && still > 8 ? '<span class="warn">麥克風沒有收到歌聲</span>' : t.lines ? `${one ? `<span class="one">這句 ${mark10(V.total([one]).round)} 分　</span>` : ''}平均 ${mark10(t.round)} 分` : '');
  if (flash) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
}
const card = $('#card');
function report() {
  const t = sum(); if (!t.lines) { toast('還沒有分數。打開音階圖，跟著唱完一句就會開始計分。'); return; }
  const able = notes.filter(c => c.n).length;
  $('#cardb').innerHTML = `${leak && !play ? '<p class="bad">這個分數不準：麥克風收到喇叭的聲音。請戴耳機，再按「重新計分」。</p>' : ''}<div class="tot"><b>${t.all.toFixed(1)}</b> 分</div><div class="two">總分等於 音高 <b>${t.pitch.toFixed(1)}</b> 乘以 長度 <b>${t.len.toFixed(1)}</b></div>
   <p>唱了 ${t.lines} 句，這首可以計分的有 ${able} 句。八度調整：${opt.oct ? '開' : '關'}。${t.lines ? t.pitch + 5 < t.len ? '先練音高：看圖上的橘線在橫條上面還是下面。' : t.len + 5 < t.pitch ? '先練長度：每個字唱到橫條結束再停。' : '' : ''}</p>
   <div class="rows">${marksOf.map((_, i) => markOf(i) && V.total([markOf(i)])).map((r, i) => r ? `<button data-i="${i}"><span>${i + 1}</span><span class="j">${esc(orig(L[i]))}</span><span class="eq">音高 <i>${r.pitch.toFixed(1)}</i> X 長度 <i>${r.len.toFixed(1)}</i> = ${mark10(r.round)}</span></button>` : '').join('')}</div>`;
  if (!card.open) card.showModal();
}
card.addEventListener('click', e => {
  if (e.target === card || e.target.closest('[data-x]')) { card.close(); return; }
  const b = e.target.closest('[data-i]'); if (b) { card.close(); rep = null; playLine(+b.dataset.i); }
});
function wipe() { clean(); card.close(); picture(); toast('分數清掉了，從現在開始重新計分。'); }
$('#cardz').onclick = wipe;

/* ----- 錄音 ----- */
const KIND = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'];
let kept = [];                                             // 這次開網頁錄的，還沒存到電腦的也在這裡
const stampName = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
async function startRec() {
  if (rec || asking) return;
  if (play) endPlay();
  if (cal) showCal(false);
  if (window.showDirectoryPicker) { try { await recDir(true); } catch (e) { if (e.name !== 'AbortError') toast(e.message); } }        // 先選好資料夾，唱完才能直接存
  if (!await openMic()) return;
  const type = KIND.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); if (!type) { toast('這個瀏覽器不能錄音，請改用 Chrome 或 Edge。'); return; }
  const m = new MediaRecorder(mic.s, { mimeType: type, audioBitsPerSecond: 128000 }), chunks = []; clean();
  m.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  await new Promise(r => { m.onstart = r; m.start(1000); });
  rec = { m, chunks, type, t0: secs(), segs: [], tone: [], song, day: new Date() };
  stamp(true); recUI(); start();
}
/* 錄音第幾秒、歌曲在第幾秒：只有跳句、暫停、換速度時才多記一筆 */
function stamp(force) {
  if (!rec) return;
  const r = secs() - rec.t0 + FILE_LATE, v = au.paused || au.seeking ? 0 : au.playbackRate, t = au.currentTime, p = rec.segs[rec.segs.length - 1];
  const go = p ? p[1] + (r - p[0]) * p[2] : 0, jump = force || !p || v !== p[2] || Math.abs(t - go) > 0.05;
  if (jump) { rec.segs.push([Math.max(0, r), t, v]); rec.fix = r + 0.4; rec.first = true; }
  else if (r > rec.fix) {                                  // 剛跳過去時，瀏覽器說的位置還不準：過 0.4 秒再對一次，回頭修正那一段的起點
    if (rec.first) p[1] += t - go; else if (Math.abs(t - go) > 0.01) rec.segs.push([r, t, v]);
    rec.first = false; rec.fix = r + 5;
  }
}
async function stopRec() {
  const q = rec; if (!q || q.end) return; q.end = true;
  au.pause(); await new Promise(r => setTimeout(r, 250 + opt.lag * 1000)); settle(0.05);           // 最後一個字的聲音還在路上
  const len = secs() - q.t0 + FILE_LATE, t = sum();
  await new Promise(r => { q.m.onstop = r; q.m.stop(); }); rec = null;
  const name = `${q.song.id}_${stampName(q.day)}`, ext = q.type.includes('mp4') ? '.m4a' : q.type.includes('webm') ? '.webm' : '.ogg', n3 = x => Math.round(x * 1000) / 1000, segs = q.segs.map(s => [n3(s[0]), n3(s[1]), s[2]]);
  const lines = V.takes(segs, len, L, opt.lag).map(k => ({ '第幾句': k.i + 1, '錄音開始': n3(k.a), '錄音結束': n3(k.b), '歌曲開始': L[k.i].s, '歌詞': orig(L[k.i]) }));
  const meta = { '說明': '錄音的時間紀錄。「句」是第幾句字幕在錄音檔的第幾秒。「對照」是 [錄音第幾秒, 那時歌曲播到第幾秒, 播放速度（0 是暫停）]。「對齊」是麥克風慢了幾秒。請和同名的聲音檔放在一起。',
    '歌曲': q.song.id, '歌名': q.song.title, '歌手': q.song.artist, '錄音檔': name + ext, '錄音時間': q.day.toLocaleString('zh-TW', { hour12: false }), '長度': n3(len), '對齊': opt.lag, '分數': t.lines ? { '總分': t.all, '音高': t.pitch, '長度': t.len, '句數': t.lines, '八度調整': opt.oct ? '開' : '關' } : null,
    '句': lines, '對照': segs, '音高': V.b64(Uint8Array.from(q.tone)) };
  const k = { name, meta, blob: new Blob(q.chunks, { type: q.type.split(';')[0] }), saved: false }; kept.unshift(k);
  recUI(); closeMic(); const say = t.lines ? `這次 ${t.all.toFixed(1)} 分。` : '';
  try { await keepRec(k); toast(`錄音已存到「錄音」資料夾。${say}按「回放」就能聽。`); }
  catch (e) { toast(`錄音還沒存到電腦${e.name === 'AbortError' || e.name === 'SecurityError' || e.name === 'NotAllowedError' ? '' : '（' + e.message + '）'}。請按「回放」，再選「存到電腦」。關掉網頁就會不見。`); }
}
function metaText(m) { return JSON.stringify(m, null, 1).replace(/\[\s+([\d.]+),\s+([\d.]+),\s+([\d.]+)\s+\]/g, '[$1, $2, $3]').replace(/\{\s+("第幾句"[^{}]*?)\s+\}/g, (_, x) => '{ ' + x.replace(/\s*\n\s*/g, ' ') + ' }') + '\n'; }
async function keepRec(k) {
  if (!window.showDirectoryPicker) { downloadBlob(k.meta['錄音檔'], k.blob); download(k.name + '.json', metaText(k.meta)); k.saved = true; return; }
  const d = await recDir(true);
  for (const [n, b] of [[k.meta['錄音檔'], k.blob], [k.name + '.json', metaText(k.meta)]]) { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(b); await w.close(); }
  k.saved = true;
}
function downloadBlob(name, b) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
function recUI() { const b = $('#rec'); b.classList.toggle('red', !!rec); b.innerHTML = S(rec ? I.stop : I.rec); b.dataset.tip = rec ? '停止錄音，存檔' : '錄音：錄下你唱的'; b.setAttribute('aria-label', b.dataset.tip); points(); }
addEventListener('beforeunload', e => { if (rec || kept.some(k => !k.saved)) e.preventDefault(); });

/* 「錄音」資料夾：第一次請使用者選「日文歌詞」資料夾，之後記住。 */
const idb = (f) => new Promise((ok, no) => { const q = indexedDB.open('sing', 1); q.onupgradeneeded = () => q.result.createObjectStore('h'); q.onerror = () => no(q.error); q.onsuccess = () => { try { const t = q.result.transaction('h', 'readwrite'), r = f(t.objectStore('h')); t.oncomplete = () => { ok(r.result); q.result.close(); }; t.onerror = () => no(t.error); } catch (e) { no(e); } }; });
/* 以前選過的資料夾。重開網頁後，瀏覽器會再問一次能不能用；不允許、或資料夾不在了，就是 null。 */
async function known(key, ask) {
  const old = await idb(s => s.get(key)).catch(() => null); if (!old) return null;
  try {
    let p = await old.queryPermission({ mode: 'readwrite' }); if (p !== 'granted' && ask) p = await old.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') return null;
    await old.keys().next(); return old;
  } catch (e) { if (e.name === 'SecurityError') throw e; return null; }
}
let rdir = null;
async function recDir(ask, pick = ask) {
  rdir = rdir || await known('rec', ask); if (rdir) return rdir;
  if (!pick) return null;
  toast('請選「日文歌詞」資料夾，錄音會存在裡面的「錄音」資料夾。');
  const d = await showDirectoryPicker({ id: 'sing', mode: 'readwrite', startIn: 'documents' });
  rdir = d.name === '錄音' ? d : await d.getDirectoryHandle('錄音', { create: true });
  await idb(s => s.put(rdir, 'rec')).catch(() => {});
  return rdir;
}

/* ----- 回放 -----
   以錄音檔為準，歌曲跟著它走：錄音時跳到哪一句、暫停、換速度，回放時都一樣。 */
async function records() {
  const out = kept.slice(), d = await recDir(true, false).catch(e => { if (e.name !== 'AbortError') toast(e.message); return null; });
  if (d) for await (const [n, h] of d.entries()) {
    if (!n.endsWith('.json') || out.some(k => k.name + '.json' === n)) continue;
    try { const meta = JSON.parse(await (await h.getFile()).text()); if (meta['錄音檔'] && meta['對照']) out.push({ name: n.slice(0, -5), meta, dir: d, saved: true }); } catch { /* 不是錄音的時間紀錄 */ }
  }
  return out.sort((a, b) => a.name.slice(-17) < b.name.slice(-17) ? 1 : -1);
}
const when = k => { const m = k.name.match(/(\d{4})-(\d\d)-(\d\d)_(\d\d)(\d\d)\d\d$/); return m ? `${+m[2]}/${+m[3]} ${m[4]}:${m[5]}` : k.name; };
async function backMenu() {
  if (rec) { toast('請先停止錄音。'); return; }
  const all = window.showDirectoryPicker ? await records() : kept, here = all.filter(k => k.meta['歌曲'] === song.id), rest = all.filter(k => k.meta['歌曲'] !== song.id && SONGS.some(s => s.id === k.meta['歌曲']));
  const row = (k, t) => ({ h: `${t ? esc(k.meta['歌名']) + '　' : ''}${when(k)}　${mmss(k.meta['長度'])}${k.meta['分數'] ? '　' + Math.round(k.meta['分數']['總分']) + ' 分' : ''}${k.saved ? '' : '　<span class="un">還沒存檔</span>'}`, v: !!play && play.k.name === k.name, f: () => openPlay(k) });
  const lost = kept.filter(k => !k.saved);
  menu($('#replay'), [...(play ? [{ h: S(I.stop, 22) + '結束回放', f: endPlay }] : []), ...lost.map(k => ({ h: S(I.save, 22) + '存到電腦：' + when(k), f: () => keepRec(k).then(() => toast('存好了，在「錄音」資料夾。'), e => toast('沒有儲存：' + (e.name === 'AbortError' ? '沒有選資料夾。' : e.message))) })),
    ...(window.showDirectoryPicker && !rdir ? [{ h: '選擇放錄音的資料夾…', f: () => recDir(true).then(backMenu, e => { if (e.name !== 'AbortError') toast(e.message); }) }] : []),
    { title: here.length ? `「${song.title}」的錄音` : '這首歌還沒有錄音' }, ...here.map(k => row(k)), ...(rest.length ? [{ title: '其他歌的錄音' }, ...rest.map(k => row(k, true))] : [])]);
}
async function openPlay(k) {
  try {
    const f = k.blob || await (await k.dir.getFileHandle(k.meta['錄音檔'])).getFile(), ctx = sing(), buf = await ctx.decodeAudioData(await f.arrayBuffer());
    if (play) endPlay(); if (cal) showCal(false);
    if (k.meta['歌曲'] !== song.id) load(k.meta['歌曲']); else au.pause();
    const x = buf.getChannelData(0); let e = 0, n = 0, top = 0; for (let i = 0; i < x.length; i += 7) { const v = Math.abs(x[i]); top = Math.max(top, v); if (v > 0.01) { e += v * v; n++; } }
    const gain = ctx.createGain(), lim = ctx.createDynamicsCompressor(); gain.gain.value = clamp(0.14 / (Math.sqrt(e / Math.max(1, n)) || 1), 0.5, 12); lim.threshold.value = -8; lim.ratio.value = 12; gain.connect(lim).connect(ctx.destination);      // 錄得太小聲就放大
    const segs = k.meta['對照'], lag = k.meta['對齊'] ?? opt.lag;
    clean(); rep = null; hold = null;
    play = { k, segs, lag, buf, gain, len: buf.duration, tone: V.bytes(k.meta['音高']), takes: V.takes(segs, buf.duration, L, lag), on: false, r: 0, src: null, solo: false };
    stage.classList.add('back'); $('#replay').classList.add('on'); $('#pname').textContent = PARTS[part()][0]; marks(); apply(); toast(`回放：${song.title}　${when(k)}`); playFrom(0);
  } catch (e) { toast(e.name === 'NotFoundError' ? '找不到這次錄音的聲音檔：' + k.meta['錄音檔'] : '不能回放：' + e.message); }
}
/* 現在聽到錄音的第幾秒 */
function playAt() { return !play ? 0 : play.on ? clamp(play.r + actx.currentTime - play.at - (actx.outputLatency || 0), 0, play.len) : play.r; }
function hush() { if (play && play.src) { play.src.onended = null; play.src.stop(); play.src.disconnect(); play.src = null; } }
function playFrom(r) {
  hush(); r = clamp(r, 0, play.len - 0.05); const ctx = sing(), s = ctx.createBufferSource(); s.buffer = play.buf; s.connect(play.gain); const at = ctx.currentTime + 0.03; s.start(at, r);      // 先排定時刻再播，才知道確切是什麼時候開始的
  Object.assign(play, { src: s, r, at, on: true, free: 0 }); follow(true); cancelAnimationFrame(raf); raf = requestAnimationFrame(loopTick); pp();
}
function playStop() { const r = playAt(); hush(); play.on = false; play.r = r; au.pause(); pp(); tick(); }
function endPlay() { if (!play) return; hush(); play = null; au.pause(); au.playbackRate = opt.rate; stage.classList.remove('back'); $('#replay').classList.remove('on'); clean(); apply(); label(); pp(); if (chart) openMic().then(() => points()); tick(); }
/* 讓歌曲跟上錄音。瀏覽器跳到新位置後，要過一下（late 秒）才會真的出聲，所以跳的時候先多跳一點。
   late 會照實際量到的差距自己修正。不用調速度來追：每調一次速度，瀏覽器自己又會慢一點。 */
let late = 0.045;
function follow(jump) {
  const p = V.at(play.segs, playAt() - play.lag), now = secs();
  const go = again => { au.currentTime = clamp(p.t + late * p.v, 0, dur()); au.playbackRate = p.v; play.free = now + 0.3; play.err = []; play.again = again; };
  if (!p.v) { if (!au.paused) au.pause(); if (Math.abs(au.currentTime - p.t) > 0.05 && now > play.free) { au.currentTime = p.t; play.free = now + 0.3; } return; }
  if (au.paused || au.ended) { if (p.t < dur() - 0.05) { go(false); start(); } return; }
  if (jump) { go(false); return; }
  if (au.seeking || now < play.free) return;
  const d = p.t - au.currentTime;
  if (Math.abs(d) > 0.15 || Math.abs(au.playbackRate - p.v) > 0.001) { go(false); return; }
  play.err.push(d); if (play.err.length < 12) return;
  const m = V.med(play.err); play.err = []; play.free = now + 1;
  if (Math.abs(m) > 0.012) { late = clamp(late + m / p.v, 0, 0.25); if (Math.abs(m) > 0.03 && !play.again) go(true); }
}
/* 現在是錄音裡的第幾次（takes 的編號） */
function takeNow() { const r = playAt(); let k = -1; play.takes.forEach((x, j) => { if (x.a <= r + 0.05) k = j; }); return k; }
function playTake(k) { if (!play.takes.length) { playFrom(0); return; } hold = null; playFrom(play.takes[clamp(k, 0, play.takes.length - 1)].a); tick(); }

/* ---------- 鍵盤 ---------- */
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key.toLowerCase() === 'z' && cal) { e.preventDefault(); $('#undo').click(); return; }
  if (e.ctrlKey || e.altKey || e.metaKey || ab.open || card.open || e.target.matches('select,textarea,input:not([type=range])')) return;
  if (e.key === 'Escape') { closeMenu(); return; }
  if (pop) { if (e.key.startsWith('Arrow')) { e.preventDefault(); const b = $$('button:enabled', pop), i = b.indexOf(document.activeElement); b[(i + (e.key === 'ArrowUp' ? -1 : 1) + b.length) % b.length].focus(); } return; }
  if (e.target.matches('input[type=range]') && e.key.startsWith('Arrow')) return;
  if (e.key === ' ' && e.target.matches('button:focus-visible')) return;       // 用 Tab 選到按鈕時，空白鍵就是按下它
  const act = { ' ': () => cal ? (e.repeat || mark()) : (e.repeat || toggle()), '0': toggle, '1': () => $('#first').click(), ArrowDown: () => $('#first').click(), ArrowUp: () => $('#again').click(), ArrowLeft: () => step(-1), ArrowRight: () => step(1) }[e.key];
  if (act) { e.preventDefault(); act(); }
});
addEventListener('resize', () => { closeMenu(); wave(); });
au.muted = opt.mute;
load(opt.song);
if (opt.chart) setChart(true);
})();
