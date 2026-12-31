"""算出每個字開口的時間，存成 <歌名>_逐字.json。原理與步驟見「製作字幕方法.md」。

用法：python chars.py <模型資料夾> [--全部重算] <歌名> [<歌名> …]
平常由 build_songs.py 自動呼叫，只補「還沒有逐字時間」或「歌詞改過」的句子。

存的是「距離這句開始幾秒」，不是整首歌的第幾秒：改了某一句的開始時間，整句的字會一起移動。
"""
import collections, os, re, sys, time
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import lyrics as L

# 英文歌詞照唱出來的發音拼，模型比較認得
SAY = {'i': 'a', 'you': 'yu', 'love': 'lav', 'get': 'ge', 'up': 'a', 'burning': 'banin', 'heart': 'hat', 'dance': 'dans',
       'desire': 'dezaia', 'woo': 'u', 'woh': 'wo', 'ah': 'a', 'yeah': 'ye', 'the': 'za', 'my': 'mai', 'baby': 'beibi'}
CLEAR = 0.2                                 # 分數低於這個，表示這個字聽不清楚
VOWEL_LATE = 0.05                           # 只有母音的字（あいうえお），模型固定晚這麼多才認出來


def say(u):
    """這個字要用哪些字母去對。促音和長音的尾巴沒有獨立的聲音，不放進去。"""
    r = re.sub('[^a-z]', '', (u[1] or u[0]).lower())
    if not u[1]:
        return SAY.get(r, r)
    if len(r) > 2 and (r[-1] in 'kstpc' or r[-2:] in ('ou', 'uu', 'oo')):
        r = r[:-1]
    return r


def raw(timer, em, env, a, b, l):
    """一句的每個字：[(開口時間, 分數)]；沒有聲音的字（標點）是 None。只在這句的範圍內找。"""
    us = L.units(l)
    k0, k1 = int(a / 0.02), min(len(em), int(b / 0.02) + 8)
    if l.get('lang') == 'zh':
        import zh
        said = zh.sounds(us)
    else:
        said = [say(u) for u in us]
    if not any(said):
        return [None] * len(us)
    got = timer.letters(em[k0:k1], said, k0 * 0.02)
    out = []
    for j, g in enumerate(got):
        if not g:
            out.append(None)
            continue
        t = g[0][0]
        if j and len(said[j]) == 1 and said[j] in 'aiueo' and out[-1]:
            t = max(t - VOWEL_LATE, out[-1][0] + 0.04)
        out.append((t, float(np.mean([x[2] for x in g]))))
    for j in range(1, len(out)):                             # 長音「ー」沒有新的聲音，放在前一個字之後一點點
        if us[j][0][0] == 'ー' and out[j - 1] and (not out[j] or out[j][1] < CLEAR):
            end = next((x[0] for x in out[j + 1:] if x), b)
            out[j] = (out[j - 1][0] + min(0.4, (end - out[j - 1][0]) / 2), CLEAR)
    return out


def twins(rows, text):
    """同一首歌裡歌詞一樣的句子，唱的節奏幾乎一樣（中位數只差 0.02 秒）。聽不清楚的字，就照唱得最清楚的那一次。"""
    groups = collections.defaultdict(list)
    for i, t in enumerate(text):
        if len(t) >= 4 and all(rows[i]):
            groups[tuple(t)].append(i)
    moved = 0
    for ids in groups.values():
        best = max(ids, key=lambda i: np.mean([x[1] for x in rows[i]]))
        m = np.array(rows[best])
        for i in ids:
            r = np.array(rows[i])
            if i == best or r[:, 1].mean() >= m[:, 1].mean():
                continue
            gap = r[:, 0] - m[:, 0]
            sure = r[:, 1] >= CLEAR
            if sure.mean() < 0.3:                            # 整句幾乎都聽不清楚（例如淡出）：從開口那一刻算起，整句照抄
                sure[:] = False
            elif not 0.7 < (r[-1, 0] - r[0, 0]) / max(m[-1, 0] - m[0, 0], 0.1) < 1.4:
                continue                                     # 這一次唱得明顯比較快或比較慢，不能照抄
            doubt = ~sure | (r[:, 1] < 0.5) & (m[:, 1] > r[:, 1] + 0.25)
            for j in np.flatnonzero(doubt & (m[:, 1] >= CLEAR)):
                near = [k for k in np.argsort(abs(np.arange(len(r)) - j)) if not doubt[k]][:4]
                t = m[j, 0] + (np.median(gap[near]) if near else gap[0])
                if abs(t - r[j, 0]) > (0.5 if sure[j] else 0.12):
                    r[j] = t, CLEAR
                    moved += 1
            rows[i] = [tuple(x) for x in r]
    return moved


def spread(env, a, b, n):
    """把 n 個字平均放進 a～b 之間「有歌聲」的時間裡，回傳 n 個開始時間，第一個就是 a。"""
    k0, k1 = int(a * 100), max(int(b * 100), int(a * 100) + n)
    v = env[k0:k1]
    v = v > max(-50, v.max(initial=-50) - 25)
    v = v if v.sum() >= n else np.ones(k1 - k0, bool)
    at = np.flatnonzero(v)
    return [a] + [k0 / 100 + at[len(at) * i // n] / 100 for i in range(1, n)]


def tidy(row, a, b, env):
    """順序不能顛倒；擠成一團、又聽不清楚的字，平均分配到前後兩個清楚的字之間。回傳距離 a 幾秒。"""
    n = len(row)
    t = [x[0] if x else None for x in row]
    ok = [bool(x) and x[1] >= CLEAR for x in row]
    for j in range(n):                                       # 沒有聲音的字跟著後面的字，最後一個就跟著前面的字
        if t[j] is None:
            t[j] = next((v for v in t[j + 1:] if v is not None), next((v for v in t[:j][::-1] if v is not None), a))
    j = 0
    while j < n:                                             # 一段連續聽不清楚的字
        k = j
        while k < n and not ok[k]:
            k += 1
        i = max(j - 1, 0)                                    # 從前一個清楚的字開始算
        gaps = np.diff(t[i:k + 1])
        if k > j and ((gaps < 0.09).sum() >= 2 or (gaps < 0).any()):
            t[i:k] = spread(env, t[i], t[k] if k < n else min(b, t[i] + 0.45 * (k - i)), k - i)
        j = k + 1
    out, last = [], -0.05
    for v in t:
        last = min(max(v - a, last + 0.05, 0), max(b - a - 0.05, last))
        out.append(round(last, 2))
    return out


def analyse(timer, path, lines, times, tips=None):
    """回傳每句每個字距離開始幾秒，和每句的平均分數。tips：{第幾句(從 0 起): {第幾個字(從 0 起): 整首歌的第幾秒}}"""
    import timing, whisper
    x = whisper.load_audio(path)
    em, env = timer.emit(x), timing.loud(x)
    em[timing.quiet(env, len(em)), 1:-1] -= 12
    text = [[u[0] for u in L.units(l)] for l in lines]
    rows = [raw(timer, em, env, a, b, l) for l, (a, b) in zip(lines, times)]
    twins(rows, text)
    out = []
    for i, (r, (a, b)) in enumerate(zip(rows, times)):
        for j, t in (tips or {}).get(i, {}).items():
            r[j] = (t, 1.0)
        out.append(tidy(r, a, b, env))
    return out, [float(np.mean([x[1] for x in r if x] or [0])) for r in rows]


def pin(ai, hand):
    """手動改過的字放回原位，其他字用 AI 的時間；順序顛倒時，讓旁邊的字避開。hand：{第幾個字: 距離開始幾秒}"""
    c, ends = list(ai), [-1] + sorted(hand) + [len(ai)]
    for j, v in hand.items():
        c[j] = v
    for p, q in zip(ends, ends[1:]):                         # 兩個手動的字之間
        for k in range(p + 1, q):
            c[k] = max(c[k], c[k - 1] + 0.05 if p >= 0 or k else 0)
        for k in range(q - 1, p, -1):
            c[k] = min(c[k], c[k + 1] - 0.05) if q < len(c) else c[k]
        lo = c[p] if p >= 0 else -0.05
        if q < len(c) and p + 1 < q and c[p + 1] <= lo:      # 塞不下：平均分配
            for k in range(p + 1, q):
                c[k] = lo + (c[q] - lo) * (k - p) / (q - p)
    return [v if j in hand else round(max(v, 0), 2) for j, v in enumerate(c)]


def make(timer, home, s, lines, times, again=False, out=None, before=None):
    """算好並存檔。已經有、歌詞也沒變的句子不動；again=True 全部重算。回傳算了幾句。
    before：重算之前每句的時間。手動改過的字要靠它換算成整首歌的第幾秒，才留得住；沒給就全部用 AI 的。"""
    import timing, vocals
    tag, text = vocals.tag(s), [[u[0] for u in L.units(l)] for l in lines]
    old = L.read_chars(s, text, tag)
    if all(old) and not again:
        return 0
    new, _ = analyse(timer, vocals.vocal_path(home, s), lines, times, timing.load_tips(s['stem'], tag, '逐字'))
    rows, kept = [], 0
    for i, (o, n) in enumerate(zip(old, new)):
        if o and not again:
            rows.append(o)
            continue
        hand = {}
        if o and before and len(before) == len(lines):
            # 和「AI 的時間＋程式自動擠開」比，不同的才是手動改的
            hand = {j: round(max(v + before[i][0] - times[i][0], j * 0.05), 2) for j, (v, a) in enumerate(zip(o[0], pin(o[1], {}))) if v != a}
        kept += len(hand)
        rows.append((pin(n, hand), n))
    L.write_chars(out or s['chars'], tag, text, rows)
    if kept:
        print('  保留您改過的 %d 個字：%s' % (kept, s['stem']), flush=True)
    return sum(again or not o for o in old)


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    args = sys.argv[1:]
    home, again = args.pop(0), '--全部重算' in args
    import timing, vocals
    songs = [s for s in L.find_songs()[0] if s['stem'] in args and os.path.exists(s['srt'])]
    vocals.make(home, songs)
    timer, patches = timing.Timer(home), L.load_patches()
    for n, s in enumerate(songs, 1):
        t = time.time()
        lines, times = L.read_lyrics(s['lyrics'], patches.get(s['stem']))[0], L.read_srt(s['srt'])
        if len(lines) != len(times):
            print('(%d/%d) %s　字幕和歌詞的句數不同，略過' % (n, len(songs), s['stem']), flush=True)
            continue
        k = make(timer, home, s, lines, times, again, before=times)
        print('(%d/%d) %s　%d 句逐字時間，%.0f 秒' % (n, len(songs), s['stem'], k, time.time() - t), flush=True)


if __name__ == '__main__':
    main()
