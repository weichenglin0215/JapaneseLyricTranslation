"""用「只有人聲」的聲音，算出每一句的開口與結束時間。原理與步驟見「製作字幕方法.md」。

1. 把整首歌詞的羅馬拼音，一個字母一個字母對到人聲上（模型：Meta MMS_FA）。句子之間放一個萬用符號，吸收歌詞沒寫的哼唱。
2. 開頭：在對到的第一個字母附近，找人聲音量突然升高的瞬間。
3. 結尾：從最後一個字母往後，走到尾音消失為止。
"""
import json, os, re
import numpy as np, torch, torchaudio.functional as AF, whisper

SR, HOP, FRAME = 16000, 160, 320            # 音量每格 0.01 秒，模型每格 0.02 秒
LEAD = 0.2                                  # 字幕比開口早這麼多出現，第一個音才不會被切到
JOIN = 2.2                                  # 和下一句的空檔比這短，就讓字幕留到下一句開始，不會閃一下


def load_tips(stem, tag, kind='句'):
    """tools/定位提示.json：重複句、哼唱句等 AI 分不清楚的句子，由人指定範圍。句號從 1 起算。
    提示只配合當時的音檔，換過 MP3（tag 不同）就不用。kind='逐字' 時回傳 {第幾句: {第幾個字: 開口時間}}（從 0 起）。"""
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '定位提示.json')
    if not os.path.exists(p):
        return {}
    with open(p, encoding='utf-8') as f:
        d = json.load(f).get(stem, {})
    if d and d.get('音檔') != tag:
        print('  注意：%s 換過音檔，「定位提示.json」裡這首歌的提示不能用了，請重新填。' % stem)
        return {}
    if kind == '逐字':
        return {int(i) - 1: {int(j) - 1: t for j, t in v.items()} for i, v in d.get('逐字', {}).items()}
    return {int(i) - 1: v for i, v in d.items() if i not in ('音檔', '逐字')}


def letters(l):
    if l.get('lang') == 'zh':
        import lyrics, zh
        return ''.join(zh.sounds(lyrics.units(l)))
    return re.sub(r'[^a-z]', '', (l['r'] or l['o']).lower())


class Timer:
    def __init__(self, home):
        from torchaudio.pipelines import MMS_FA as B
        from torchaudio.models import wav2vec2_model
        w = torch.load(os.path.join(home, 'mms_fa', 'model.pt'), map_location='cpu', weights_only=True)
        keep = [i for i in range(w['aux.weight'].shape[0]) if i not in B._remove_aux_axis]
        w['aux.weight'], w['aux.bias'] = w['aux.weight'][keep], w['aux.bias'][keep]
        self.net = wav2vec2_model(**B._params)
        self.net.load_state_dict(w)
        self.dev = 'cuda' if torch.cuda.is_available() else 'cpu'
        self.net.eval().to(self.dev)
        self.ids = B.get_dict(star=None)

    @torch.inference_mode()
    def emit(self, x, sec=20, pad=4):
        """每 0.02 秒，各個字母的可能性。20 秒一段，前後多聽 4 秒。"""
        out, n = [], len(x)
        for a in range(0, n, sec * SR):
            lo, hi = max(0, a - pad * SR), min(n, a + (sec + pad) * SR)
            w = torch.from_numpy(x[lo:hi].copy())[None].to(self.dev)
            e = torch.log_softmax(self.net(torch.nn.functional.layer_norm(w, w.shape))[0][0].float(), -1).cpu()
            k, c = (a - lo) // FRAME, min(sec * SR, n - a) // FRAME
            e = e[k:k + c]
            out.append(torch.cat([e, e[-1:].expand(c - len(e), -1)]) if len(e) < c else e)
        e = torch.cat(out)
        return torch.cat([e, torch.zeros(len(e), 1)], -1).numpy().copy()    # 最後一欄是萬用符號

    def align(self, em, lines, t0=0.0):
        """回傳每句 (第一個字母開始, 最後一個字母結束, 整句分數, 開頭幾個字母的分數)。"""
        star = em.shape[1] - 1
        tok, own = [star], [-1]
        for i, l in enumerate(lines):
            for ch in letters(l):
                tok.append(self.ids[ch]); own.append(i)
            tok.append(star); own.append(-1)
        a, s = AF.forced_align(torch.from_numpy(em)[None], torch.tensor([tok]), blank=0)
        got = [[] for _ in lines]                            # 每個字母 [開始, 結束, 分數]
        for q, i in zip(AF.merge_tokens(a[0], s[0].exp(), blank=0), own):
            if i >= 0:
                got[i].append((t0 + q.start * 0.02, t0 + q.end * 0.02, q.score))
        return got

    def letters(self, em, words, t0=0.0):
        """只對一句：words 是每個字的字母。回傳每個字裡各個字母的 (開始, 結束, 分數)。
        em 從這句的開始時間切起，前後各放一個萬用符號。開頭的萬用符號超過 0.5 秒就開始扣分，第一個字才會貼近開口。"""
        n, star = len(em), em.shape[1] - 1
        head = -0.5 * np.maximum(np.arange(n) - 25, 0).astype(em.dtype)
        em = np.concatenate([em, head[:, None]], 1)
        tok, own = [star + 1], [-1]
        for i, w in enumerate(words):
            tok += [self.ids[c] for c in w]; own += [i] * len(w)
        a, s = AF.forced_align(torch.from_numpy(em)[None], torch.tensor([tok + [star]]), blank=0)
        got = [[] for _ in words]
        for q, i in zip(AF.merge_tokens(a[0], s[0].exp(), blank=0), own + [-1]):
            if i >= 0:
                got[i].append((t0 + q.start * 0.02, t0 + q.end * 0.02, q.score))
        return got

    def align_all(self, em, lines, tips):
        """有「定位提示」的句子只在指定的範圍內找，前後的句子各自分開找。"""
        cut, at, t = [], 0, 0.0
        for i in sorted(tips):
            lo, hi = tips[i][:2]
            if i > at:
                cut.append((at, i, t, lo))
            cut.append((i, i + 1, lo, hi))
            at, t = i + 1, hi
        if at < len(lines):
            cut.append((at, len(lines), t, len(em) * 0.02))
        out = []
        for a, b, t0, t1 in cut:
            k = round(t0 / 0.02)
            out += self.align(em[k:round(t1 / 0.02)], lines[a:b], k * 0.02)
        return out

    def times(self, path, lines, tips=None):
        """回傳 ([開始, 結束], …) 與每句的分數。tips：{第幾句(從 0 起): [不早於, 不晚於, 開口時間(可省略), 結束時間(可省略)]}"""
        tips = tips or {}
        x = whisper.load_audio(path)
        em, env = self.emit(x), loud(x)
        hush = quiet(env, len(em))
        em[hush, 1:-1] -= 12                                 # 沒有人聲的地方不可以放字母
        raw = [summary(late_first(one_piece(g, env))) for g in self.align_all(em, lines, tips)]
        out = []
        for i, r in enumerate(raw):
            tip, prev = tips.get(i, ()), raw[i - 1][1] if i else 0
            on = tip[2] if len(tip) > 2 else attack(env, r[0], r[3], prev)
            out.append([on, r[1], tip[3] if len(tip) > 3 else None, prev])
        times = []
        for i, (on, last, end, prev) in enumerate(out):
            nxt = out[i + 1][0] if i + 1 < len(out) else len(env) / 100
            end = end or fade(env, on, last, nxt)
            # 前一句還沒唱完時只提早 0.1 秒，才不會聽到一大截前一句的尾音
            times.append([max(0, on - LEAD, min(prev, on - 0.1)), end])
        return times, [[r[2], r[3]] for r in raw], env


def arrange(times, keep=None):
    """接成字幕：不重疊；和下一句的空檔很短時，留到下一句開始。keep：{(第幾句, 0 開頭/1 結尾): 使用者自己調過的時間}"""
    out = [list(t[:2]) for t in times]
    for (i, k), v in (keep or {}).items():
        out[i][k] = v
    for i in range(len(out) - 1):
        if (i, 1) not in (keep or {}) and out[i + 1][0] - out[i][1] <= JOIN:
            out[i][1] = out[i + 1][0]
        out[i][1] = min(out[i][1], out[i + 1][0])
    return [[round(a, 2), round(max(b, a + 0.3), 2)] for a, b in out]


def quiet(env, n):
    """哪些模型格（0.02 秒）完全沒有人聲：前後 0.1 秒最大聲也不到 -50 dB。"""
    top = np.array([env[max(0, k * 2 - 10):k * 2 + 12].max(initial=-100) for k in range(n)])
    return top < -50


def one_piece(g, env, gap=1.5):
    """一句歌詞中間若隔著 1.5 秒以上的無聲，而其中一邊只有零星幾個字母，那幾個字母就是放錯了，去掉。"""
    while True:
        cut = None
        for k in range(1, len(g)):
            a, b = int(g[k - 1][1] * 100), int(g[k][0] * 100)
            if b - a > gap * 100 and longest(env[a:b] < -45) > gap * 100:
                small = min(k, len(g) - k)
                if small <= max(3, 0.2 * len(g)):
                    cut = g[k:] if k <= len(g) - k else g[:k]
                    break
        if cut is None:
            return g
        g = cut


def late_first(g):
    """第一個音幾乎聽不出來、又離第二個音很遠，表示它被放到前一句的尾音裡了，改放在第二個音前面一點。"""
    k = 1
    while k < min(3, len(g) - 1) and g[k][0] - g[k - 1][1] < 0.3:
        k += 1
    if k < len(g) and g[k][0] - g[k - 1][1] > 0.8 and np.mean([v[2] for v in g[:k]]) < 0.15 and g[k][2] > 0.3:
        t = g[k][0] - 0.3
        return [(t, t + 0.1, v[2]) for v in g[:k]] + g[k:]
    return g


def longest(m):
    best = run = 0
    for v in m:
        run = run + 1 if v else 0
        best = max(best, run)
    return best


def summary(g):
    """(第一個字母開始, 最後一個字母結束, 整句分數, 開頭幾個字母的分數)"""
    return g[0][0], g[-1][1], float(np.mean([v[2] for v in g])), float(np.mean([v[2] for v in g[:4]]))


def loud(x):
    """人聲音量（dB），每 0.01 秒一格。"""
    n = len(x) // HOP
    return 20 * np.log10(np.sqrt((x[:n * HOP].reshape(n, HOP) ** 2).mean(1)) + 1e-5)


def attack(env, t, sure, prev):
    """t 是第一個字母的位置。附近若有音量突然升高的瞬間（前後 0.06 秒差 8 dB 以上），就用那一刻。
    開頭幾個字母的分數低（和聲、哼唱）時，往前多找一點，但不早於前一句結束。
    升高之後要真的到達歌聲的音量，而且一路唱到 t 都沒有中斷，否則只是換氣或雜音。"""
    body = np.percentile(env[int(t * 100):int(t * 100) + 100], 80)
    lo = max(t - 0.25, 0.06) if sure >= 0.3 else max(t - 0.9, min(prev, t - 0.25), 0.06)
    best, at = 8, t
    for k in range(int(lo * 100), min(len(env) - 6, int((t + 0.12) * 100))):
        up = env[k:k + 6].mean() - env[k - 6:k].mean()
        if up > best and env[k + 3:k + 18].mean() > body - 14 and longest(env[k + 3:int(t * 100)] < body - 25) < 10:
            best, at = up, k / 100
    return at


def fade(env, a, b, nxt):
    """從最後一個字母結束的地方，往後走到尾音消失，最多走到下一句開口。"""
    body = env[int(a * 100):max(int(b * 100), int(a * 100) + 20)]
    low = max(-55, np.percentile(body, 80) - 25)
    k, end = int(b * 100), min(int(nxt * 100), len(env))
    while k < end and env[k:k + 12].mean() > low:
        k += 1
    return max(k / 100, a + 0.5)
