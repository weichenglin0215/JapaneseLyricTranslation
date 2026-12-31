"""用 Whisper 語音辨識，找出每一句歌詞的開始與結束時間。

每句用三種方法各算一次，再互相印證：
  A 聽寫：先聽寫整首歌，再把歌詞對上去
  B 對齊：已知歌詞，看模型的注意力落在哪一段聲音
  C 時間：已知歌詞，直接問模型這句幾秒開始、幾秒結束
"""
import re, subprocess
from difflib import SequenceMatcher
import numpy as np
import torch
import whisper
from whisper import _ALIGNMENT_HEADS
from whisper.model import ModelDimensions, Whisper
from whisper.timing import find_alignment
from whisper.tokenizer import get_tokenizer

SR = 16000
JUNK = re.compile(r'初音ミク|ご視聴|チャンネル登録|次回予告|字幕')


def load_model(path):
    from safetensors.torch import load_file
    names = [('model.', ''), ('encoder.embed_positions.weight', 'encoder.positional_embedding'),
             ('decoder.embed_positions.weight', 'decoder.positional_embedding'), ('decoder.embed_tokens', 'decoder.token_embedding'),
             ('.layers.', '.blocks.'), ('.self_attn_layer_norm', '.attn_ln'), ('.encoder_attn_layer_norm', '.cross_attn_ln'),
             ('.self_attn.', '.attn.'), ('.encoder_attn.', '.cross_attn.'), ('.q_proj', '.query'), ('.k_proj', '.key'),
             ('.v_proj', '.value'), ('.out_proj', '.out'), ('.fc1', '.mlp.0'), ('.fc2', '.mlp.2'), ('.final_layer_norm', '.mlp_ln'),
             ('encoder.layer_norm', 'encoder.ln_post'), ('decoder.layer_norm', 'decoder.ln')]
    sd = {}
    for k, v in load_file(path).items():
        if k.startswith('proj_out'):
            continue
        for a, b in names:
            k = k.replace(a, b)
        sd[k] = v
    m = Whisper(ModelDimensions(128, 1500, 1280, 20, 32, 51866, 448, 1280, 20, 4))
    miss = m.load_state_dict(sd, strict=False)
    if miss.missing_keys or miss.unexpected_keys:
        raise RuntimeError('模型檔不符：%s' % (miss,))
    m.set_alignment_heads(_ALIGNMENT_HEADS['large-v3-turbo'])
    return m.float().to('cuda' if torch.cuda.is_available() else 'cpu').eval()


def listen(model, audio):
    r = model.transcribe(audio, language='ja', word_timestamps=True, condition_on_previous_text=False,
                         fp16=model.device.type == 'cuda', temperature=(0, 0.2, 0.4))
    return r['segments']


def norm(s):
    s = re.sub(r"[^0-9a-zぁ-ゖァ-ヺー一-龯々]", '', s.lower())
    return ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)


def match(lines, segs):
    """方法 A：整首歌的字對字比對。回傳每句 (開始, 結束, 吻合比例)。
    聽錯的字雖然字不對，位置仍然有參考價值，所以一併採用。"""
    H, T = [], []
    for s in segs:
        if JUNK.search(s['text']):
            continue
        for w in s['words']:
            t = norm(w['word'])
            for i, c in enumerate(t):
                d = (w['end'] - w['start']) / len(t)
                H.append(c); T.append((w['start'] + d * i, w['start'] + d * (i + 1)))
    G, own = [], []
    for i, l in enumerate(lines):
        for c in norm(l['o']):
            G.append(c); own.append(i)
    n, m = len(G), len(H)
    S = np.zeros((n + 1, m + 1), np.int32)
    S[:, 0] = -np.arange(n + 1); S[0, :] = 0
    hs = np.array([ord(c) for c in H] or [0])
    for i in range(1, n + 1):
        diag = S[i - 1, :-1] + np.where(hs[:m] == ord(G[i - 1]), 3, -2)
        best = np.maximum(diag, S[i - 1, 1:] - 1)
        # 橫向（聽寫多出來的字）每格扣 1
        off = np.arange(1, m + 1)
        run = np.maximum.accumulate(np.concatenate([[S[i, 0]], best + off]))
        S[i, 1:] = run[1:] - off
    hit = {}
    i, j = n, int(S[n].argmax())
    while i > 0 and j > 0:
        if S[i, j] == S[i - 1, j - 1] + (3 if G[i - 1] == H[j - 1] else -2):
            hit.setdefault(own[i - 1], []).append((T[j - 1], G[i - 1] == H[j - 1]))
            i -= 1; j -= 1
        elif S[i, j] == S[i - 1, j] - 1:
            i -= 1
        else:
            j -= 1
    out = []
    for i, l in enumerate(lines):
        h = sorted(hit.get(i, []))
        n = max(1, len(norm(l['o'])))
        q = sum(ok for _, ok in h) / n
        # 聽錯的字離正確的字太遠就不採用
        good = [t for t, ok in h if ok]
        h = [t for t, ok in h if ok or (good and good[0][0] - 4 < t[0] < good[-1][1] + 4)]
        out.append((h[0][0], h[-1][1], q) if h else (None, None, 0.0))
    return out


def fill(rough, lines, total):
    """聽寫沒對上的句子，先依前後句與字數推估位置。"""
    ok = [r if r[2] >= 0.3 or (r[2] >= 0.2 and r[1] - r[0] > 2) else None for r in rough]
    # 時間必須往前走
    last = -1
    for i, r in enumerate(ok):
        if r and r[0] < last - 0.5:
            ok[i] = None
        elif r:
            last = r[0]
    est = [None] * len(ok)
    i = 0
    while i < len(ok):
        if ok[i]:
            est[i] = (ok[i][0], ok[i][1]); i += 1; continue
        j = i
        while j < len(ok) and not ok[j]:
            j += 1
        a = est[i - 1][1] if i else max(0, (ok[j][0] if j < len(ok) else total) - 7 * (j - i))
        b = ok[j][0] if j < len(ok) else min(total, a + 8 * (j - i))
        w = [max(3, len(norm(lines[k]['k'] or lines[k]['o']))) for k in range(i, j)]
        t = a
        for k in range(i, j):
            d = max(0.5, b - a) * w[k - i] / sum(w)
            est[k] = (t, t + d); t += d
        i = j
    return est, [bool(x) for x in ok]


class Forced:
    def __init__(self, model):
        self.m = model
        self.tok = get_tokenizer(True, num_languages=model.num_languages, language='ja', task='transcribe')
        self.ts0 = self.tok.timestamp_begin
        self.fp16 = model.device.type == 'cuda'

    def text(self, l):
        return self.tok.encode(re.sub(r'[….]+', '', l['o']).strip() or l['o'])

    @torch.no_grad()
    def window(self, audio, a, b, lines):
        """在 a～b 秒內強制對上 lines，回傳每句 (B開始, B結束, C開始, C結束, 平均信心)。"""
        seg = audio[int(a * SR):int(b * SR)]
        mel = whisper.log_mel_spectrogram(whisper.pad_or_trim(torch.from_numpy(seg.copy())), n_mels=128, device=self.m.device)
        mel = mel.half() if self.fp16 else mel
        toks = [self.text(l) for l in lines]
        ends = np.cumsum([len(t) for t in toks])
        bres = [None] * len(lines)
        c = 0
        for w in find_alignment(self.m, self.tok, sum(toks, []), mel, int((b - a) * 100)):
            if not w.tokens:
                continue
            k = int(np.searchsorted(ends, c, side='right')); c += len(w.tokens)
            if k < len(lines):
                s, e = a + w.start, a + w.end
                bres[k] = (min(bres[k][0], s), max(bres[k][1], e)) if bres[k] else (s, e)
        feat = self.m.encoder(mel.unsqueeze(0))
        lim = self.ts0 + int(min(b - a, 29.9) / 0.02)
        seq, low = list(self.tok.sot_sequence), self.ts0
        out = []
        for k, t in enumerate(toks):
            lg = self.m.logits(torch.tensor([seq], device=self.m.device), feat)[0, -1].float()
            s = low + int(lg[low:lim + 1].argmax()) if low < lim else lim
            seq += [s] + t
            lg = self.m.logits(torch.tensor([seq], device=self.m.device), feat)[0].float()
            lp = torch.log_softmax(lg[-len(t) - 1:-1, :self.tok.eot], -1)
            conf = float(lp[torch.arange(len(t)), torch.tensor(t)].mean())
            p = lg[-1]
            e = s + 1 + int(p[s + 1:lim + 1].argmax()) if s + 1 < lim else lim
            seq.append(e); low = e
            br = bres[k] or (None, None)
            out.append((br[0], br[1], a + (s - self.ts0) * 0.02, a + (e - self.ts0) * 0.02, conf))
        return out


def _judge(self, audio, starts, end, l):
    """裁判：從每個候選點開始聽，算出「一開口就是這句歌詞」的可能性。"""
    t = self.text(l)[:12]
    mels = []
    for a in starts:
        seg = audio[int(a * SR):int(min(end + 0.3, a + 29) * SR)]
        mels.append(whisper.log_mel_spectrogram(whisper.pad_or_trim(torch.from_numpy(seg.copy())), n_mels=128, device=self.m.device))
    x = torch.stack(mels)
    with torch.no_grad():
        feat = self.m.encoder(x.half() if self.fp16 else x)
        head = list(self.tok.sot_sequence)
        seq = torch.tensor([head + [self.ts0] + t] * len(starts), device=self.m.device)
        lg = torch.log_softmax(self.m.logits(seq, feat).float(), -1)
    h = len(head)
    early = torch.logsumexp(lg[:, h - 1, self.ts0:self.ts0 + 16], -1)          # 0.3 秒內就開口
    ids = torch.tensor(t, device=self.m.device)
    text = lg[:, h:h + len(t), :].gather(-1, ids[None, :, None].expand(len(starts), -1, 1))[..., 0]
    return early.cpu().numpy(), text.cpu().numpy()


Forced.judge = _judge


def one_pass(F, audio, lines, est, only=None):
    total, out = len(audio) / SR, {}
    for i in (range(len(lines)) if only is None else only):
        # 前後各多帶一句，邊界才不會被切壞
        lo, hi = i, i
        if i and est[i][1] - est[i - 1][0] < 24 and est[i][0] - est[i - 1][1] < 6:
            lo = i - 1
        if i + 1 < len(lines) and est[i + 1][1] - est[lo][0] < 26 and est[i + 1][0] - est[i][1] < 6:
            hi = i + 1
        a = max(0, est[lo][0] - (1.0 if lo < i else 3.0))
        b = max(min(total, a + 29.9, est[hi][1] + 1.5), min(total, a + 3))
        out[i] = F.window(audio, a, b, lines[lo:hi + 1])[i - lo] + (a, b)
    return out


def drop_edges(W):
    """落在取樣範圍邊界上的答案不是真的答案，去掉。"""
    bs, be, cs, ce, conf, wa, wb = W
    bs = None if bs is None or bs - wa < 0.12 else bs
    cs = None if cs - wa < 0.12 else cs
    be = None if be is None or wb - be < 0.12 else be
    ce = None if wb - ce < 0.12 else ce
    return bs, be, cs, ce, conf


def fuse(rough, raw, est):
    """三法投票。回傳每句 [開始, 結束, 把握度 0~1]。"""
    out = []
    for i, (A, W) in enumerate(zip(rough, raw)):
        bs, be, cs, ce, conf = drop_edges(W)
        a_ok = A[2] >= 0.3
        prev = out[-1][1] if out else 0
        cands = [x for x in (cs, A[0] if a_ok else None) if x is not None] or [est[i][0]]
        # 方法 B 會把前面的空檔算進來，只有緊接上一句時才可信
        if bs is not None and (bs - prev < 0.15 and min(cands) - bs < 0.6 or bs > min(cands)):
            cands.append(bs)
        s = float(np.median(cands))
        ends = [x for x in (ce, be, A[1] if a_ok else None) if x is not None] or [est[i][1]]
        e = float(np.median(ends))
        spread = min((abs(x - y) for k, x in enumerate(cands) for y in cands[k + 1:]), default=9)
        sure = 1.0 if spread <= 0.35 else 0.7 if spread <= 0.8 else 0.4 if spread <= 1.5 else 0.1
        if conf < -2.5:
            sure = min(sure, 0.3)
        out.append([s, max(e, s + 0.4), sure])
    for i in range(len(out) - 1):                       # 不可重疊、不可倒退
        if out[i + 1][0] <= out[i][0] + 0.3:
            out[i + 1][0] = out[i][0] + 0.3
            out[i + 1][1] = max(out[i + 1][1], out[i + 1][0] + 0.4)
            out[i + 1][2] = 0.1
        out[i][1] = min(out[i][1], out[i + 1][0])
    return out


def settle(F, audio, lines, rough, raw, est):
    """三法不一致的句子交給裁判決定，回傳最後的時間。"""
    total = len(audio) / SR
    now = fuse(rough, raw, est)
    for i, (s, e, sure) in enumerate(now):
        if sure >= 1.0:
            continue
        W = drop_edges(raw[i])
        lo_lim = now[i - 1][0] + 0.8 if i else 0
        hi_lim = min(total - 0.5, e - 0.5, now[i + 1][0] + 3 if i + 1 < len(now) else total)
        cands = [x for x in (W[2], W[0], rough[i][0] if rough[i][2] >= 0.2 else None, est[i][0])
                 if x is not None and lo_lim <= x <= hi_lim] or [min(max(s, lo_lim), max(lo_lim, hi_lim))]
        a, b = max(lo_lim, min(cands) - 0.4), min(max(hi_lim, lo_lim + 0.1), max(cands) + 2.0)
        grid = np.linspace(a, b, int(min(28, max(2, (b - a) / 0.2 + 1))))
        _, x = F.judge(audio, list(grid), max(e, b + 1), lines[i])
        v = x[:, :3].sum(1) + x.sum(1)
        # 從哪裡以後開始聽，就聽不完整了？往前推固定的時間就是開頭（用已知正確的句子校準過）
        gap = i == 0 or max(cands) - now[i - 1][1] > 1.0
        best = float(grid[np.where(v >= v.max() - 3)[0].max()]) - (0.8 if gap else 1.2)
        best = min(max(best, a), max(cands) + 0.6)
        near = min(cands, key=lambda c: abs(c - best))
        if abs(near - best) <= 0.6:
            now[i] = [near, max(e, near + 0.6), 0.8]
        else:
            now[i] = [max(lo_lim, best), max(e, best + 0.6), 0.3]
        if W[4] < -2.5 or rough[i][2] < 0.2:
            now[i][2] = min(now[i][2], 0.3)
    for i in range(len(now) - 1):
        if now[i + 1][0] <= now[i][0] + 0.5:
            now[i + 1][0] = now[i][0] + 0.5
            now[i + 1][1] = max(now[i + 1][1], now[i + 1][0] + 0.5)
            now[i][2] = now[i + 1][2] = 0.1
        # 兩句之間幾乎沒有空檔時，讓前一句唱到下一句開始
        if now[i + 1][0] - now[i][1] < 0.4:
            now[i][1] = now[i + 1][0]
    now[-1][1] = min(now[-1][1], total)
    return [[round(s, 2), round(e, 2), round(c, 1)] for s, e, c in now]


def voice(path):
    """人聲多半放在左右聲道正中央。取出中央、人聲頻段的音量，每格 0.02 秒，單位 dB。"""
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-vn', '-ac', '2', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True).stdout
    x = torch.from_numpy(np.frombuffer(raw, np.int16).reshape(-1, 2).T.astype(np.float32) / 32768)
    Z = torch.stft(x, 1024, 320, window=torch.hann_window(1024), return_complex=True)
    l, r = Z[0], Z[1]
    x = l * r.conj()
    like = 2 * x.abs() / (l.abs() ** 2 + r.abs() ** 2 + 1e-9) * (torch.cos(torch.angle(x)) > 0.9)
    mid = (l + r).abs() / 2 * ((like - 0.8) / 0.2).clamp(0, 1)
    return (10 * torch.log10((mid[20:218] ** 2).sum(0) + 1e-8)).numpy()


def snap(F, audio, env, lines, times):
    """前面有空檔的句子，AI 標的開始時間常常偏早。附近若有明顯的人聲響起，就貼齊那一刻。
    貼齊後先請裁判聽一次，確定第一個音沒有被切掉才採用。"""
    out = [list(t) for t in times]
    for i, (s, e, c) in enumerate(times):
        if i and s - times[i - 1][1] < 0.8:
            continue
        g = {}
        for k in range(int(max(0.5, s - 0.3) / 0.02), int(min(s + 1.4, e - 0.6) / 0.02)):
            if k + 25 < len(env) and env[k:k + 25].mean() - env[k - 25:k].mean() > 3:
                g[k] = env[k:k + 12].mean() - env[k - 15:k].mean()
        # 每一次明顯變大聲的瞬間都是候選，最明顯的先試
        tops = [k for k, v in g.items() if v >= 5 and v == max(g.get(n, -99) for n in range(k - 12, k + 13))]
        tops = [k * 0.02 - 0.1 for k in sorted(tops, key=lambda k: -g[k])[:5]]
        if not tops:
            continue
        _, x = F.judge(audio, [s] + tops, e, lines[i])
        v = x[:, :3].sum(1) + x.sum(1)
        good = [t for t, q in zip(tops, v[1:]) if q >= v[0] - 1.5]
        if good:
            out[i][0] = round(good[0], 2)
            if i and out[i - 1][1] > out[i][0]:
                out[i - 1][1] = out[i][0]
    return out


def hear(F, audio, spans, lang='ja'):
    """不提供歌詞，把每一段單獨切出來重新聽寫。用來檢查時間對不對。"""
    opt = whisper.DecodingOptions(language=lang, without_timestamps=True, fp16=F.fp16, temperature=0, sample_len=60)
    out = []
    for q in range(0, len(spans), 20):
        mels = [whisper.log_mel_spectrogram(whisper.pad_or_trim(torch.from_numpy(audio[int(max(0, a - .1) * SR):int((b + .15) * SR)].copy())),
                                            n_mels=128, device=F.m.device) for a, b in spans[q:q + 20]]
        out += [r.text for r in whisper.decode(F.m, torch.stack(mels), opt)]
    return out


def alike(l, heard):
    """聽到的內容涵蓋這句歌詞的比例（0~1），漢字與假名取較高者。中文比發音。"""
    if l.get('lang') == 'zh':
        import zh
        return zh.alike(l['o'], heard)
    h = norm(heard)
    def part(x):
        return sum(b.size for b in SequenceMatcher(None, x, h, False).get_matching_blocks()) / max(1, len(x))
    return max(part(norm(l['o'])), part(norm(l['k'])) if l['k'] else 0)


def relocate(F, audio, lines, a, b):
    """在 a～b 秒之間重新尋找這幾句的開頭：每 0.3 秒試聽一次，挑出順序正確、可能性最高的組合。"""
    step = max(0.3, (b - a) / 110)
    grid = np.arange(a, max(a + step, b - 0.6), step)
    opts = []
    for l in lines:
        v = []
        for q in range(0, len(grid), 28):
            g = grid[q:q + 28]
            _, x = F.judge(audio, list(g), min(b, g[-1] + 14), l)
            v += list(x[:, :3].sum(1) + x.sum(1))
        v = np.array(v)
        # 過了某一刻開始聽就聽不到這句了，那一刻就是這句的開頭
        c = [(k, v[k]) for k in range(len(v)) if v[k] >= v.max() - 6 and (k + 1 == len(v) or v[k + 1] < v[k] - 2)]
        opts.append(c or [(int(v.argmax()), v.max())])
    best = {-1: (0.0, [])}
    for c in opts:
        new = {}
        for k, q in c:
            old = [(sc, path) for p, (sc, path) in best.items() if p < 0 or grid[k] - grid[p] >= 1.0]
            if old:
                sc, path = max(old, key=lambda t: t[0])
                new[k] = (sc + q, path + [k])
        if not new:
            return None
        best = new
    path = max(best.values(), key=lambda t: t[0])[1]
    return [max(a, float(grid[k]) - 0.5) for k in path]


def twice(l):
    """開頭的詞馬上又重複一次（YES-YES-YES、さよなら さよなら）。"""
    t = norm(l['o'])
    return any(t[:n] == t[n:2 * n] for n in range(2, len(t) // 2 + 1))


def onset(F, audio, env, lines, times, reach=6.0):
    """開頭標得太早（把前一句的尾音或間奏算進來）的句子，往後找真正開口的瞬間。
    人聲突然變大的每一刻都是候選。從那一刻開始聽，這句仍然完整，就表示前面都還沒開口；取最晚的一個。"""
    out = [list(t) for t in times]
    for i, (s, e, c) in enumerate(times):
        if re.match(r'[A-Za-z]', lines[i]['o']) and not lines[i]['o'].isascii() and not twice(lines[i]):
            continue                                        # 「WOO… 僕の」這種哼唱開頭，字對不準
        g = {k: env[k:k + 12].mean() - env[k - 15:k].mean()
             for k in range(int(max(0.4, s - 0.3) / 0.02), int(min(s + reach, e - 0.6) / 0.02)) if k + 12 < len(env)}
        tops = [k * 0.02 - 0.1 for k, v in g.items() if v >= 7 and v == max(g.get(n, -99) for n in range(k - 12, k + 13))]
        if not tops:
            continue
        ask = [s] + tops
        x = np.concatenate([F.judge(audio, ask[q:q + 28], e, lines[i])[1] for q in range(0, len(ask), 28)])
        v = x[:, :3].sum(1) + x.sum(1)
        rep = twice(lines[i])
        good = [t for t, q in zip(tops, v[1:]) if q >= v.max() - (1 if rep else 2)]
        t = (good[0] if rep else good[-1]) if good and v.max() > -40 else s
        if norm(lines[i]['k'] or lines[i]['o'])[:1] in set('さしすせそちつはひふへほ'):
            t -= 0.12                                       # 氣音開頭：聲音變大之前就已經開口了
        if t > s + 0.1:
            out[i][0] = round(t, 2)
            if i and 0 < t - out[i - 1][1] <= 2.2:          # 空檔很短就讓前一句留到這句開口，字幕才不會閃一下
                out[i - 1][1] = out[i][0]
    return not_cut(F, audio, lines, times, out)


def not_cut(F, audio, lines, old, new):
    """防止切掉第一個詞：往後移過的句子，重新聽寫如果比原本不完整，就往前退一點。"""
    out = [list(t) for t in new]
    moved = [i for i in range(len(out)) if out[i][0] > old[i][0] + 0.1]
    if not moved:
        return out
    a = hear(F, audio, [(old[i][0], out[i][1]) for i in moved])
    b = hear(F, audio, [out[i][:2] for i in moved])
    for i, x, y in zip(moved, a, b):
        if alike(lines[i], y) < alike(lines[i], x) - 0.1:
            t = round(max(old[i][0], out[i][0] - 0.4), 2)
            if i and out[i - 1][1] > t:
                out[i - 1][1] = t
            out[i][0] = t
    return out


def polish(F, audio, env, lines, times):
    """最後一關：貼齊人聲 → 逐句重新聽寫驗證 → 聽不到該句歌詞的地方重新尋找 → 找出真正開口的瞬間 → 重新評定把握度。"""
    total, times = len(audio) / SR, snap(F, audio, env, lines, times)
    score = [alike(l, h) for l, h in zip(lines, hear(F, audio, [t[:2] for t in times]))]
    i = 0
    while i < len(lines):
        if score[i] >= 0.4:
            i += 1; continue
        j = i
        while j + 1 < len(lines) and (score[j + 1] < 0.4 or times[j + 1][2] < 0.5):
            j += 1
        lo = i
        while lo and times[lo - 1][2] < 0.5:
            lo -= 1
        a = times[lo - 1][1] - 0.4 if lo else max(0, times[j][1] - 100)
        b = times[j + 1][0] if j + 1 < len(lines) else min(total, times[lo][0] + 100)
        got = relocate(F, audio, lines[lo:j + 1], a, b) if 1 < b - a < 120 else None
        if got:
            size = [sum(0.35 if c.isascii() else 1 for c in norm(l['k'] or l['o'])) for l in lines[lo:j + 1]]
            long = [max(2.0, 0.42 * n) for n in size]
            new = [[s, min(got[k + 1] if k + 1 < len(got) else b, s + long[k] * 1.8), 0.3] for k, s in enumerate(got)]
            new = [[round(x, 2) for x in t] for t in new]
            sub = [alike(l, h) for l, h in zip(lines[lo:j + 1], hear(F, audio, [t[:2] for t in new]))]
            if sum(sub) > sum(score[lo:j + 1]) + 0.2:               # 真的變好才採用
                times[lo:j + 1], score[lo:j + 1] = new, sub
                if lo and times[lo - 1][1] > new[0][0]:
                    times[lo - 1][1] = new[0][0]
        i = j + 1
    times = onset(F, audio, env, lines, times)
    score = [alike(l, h) for l, h in zip(lines, hear(F, audio, [t[:2] for t in times]))]
    for t, q in zip(times, score):
        t[2] = max(t[2], 0.8) if q >= 0.6 else min(t[2], 0.3) if q < 0.4 else t[2]
    return times, score


def analyse(model, audio, lines, segs=None):
    total = len(audio) / SR
    segs = segs if segs is not None else listen(model, audio)
    rough = match(lines, segs)
    est, anchored = fill(rough, lines, total)
    F = Forced(model)
    raw = one_pass(F, audio, lines, est)
    # 第二輪：用第一輪的結果重新取範圍，只重做還不確定的句子
    now = fuse(rough, [raw[i] for i in range(len(lines))], est)
    raw.update(one_pass(F, audio, lines, [(s, e) for s, e, _ in now], [i for i, x in enumerate(now) if x[2] < 0.7]))
    raw = [raw[i] for i in range(len(lines))]
    return {'segs': segs, 'rough': rough, 'est': est, 'anchored': anchored, 'raw': raw,
            'times': settle(F, audio, lines, rough, raw, est), 'total': total}
