"""用第二個 AI（Qwen3-ForcedAligner）檢查字幕時間。原理與步驟見「製作字幕方法.md」。

用法：python check.py <模型資料夾> <歌名> [<歌名> …]
平常自動執行：analyze.py 每次產生字幕時間後都檢查一次；build_songs.py 會補還沒檢查過的歌。

它只檢查，不改任何時間。結果存在 歌曲資料/檢查/<歌名>.json，記的是「它認為每個字在整首歌的第幾秒」。
要不要標出來，是 build_songs.py 用 verdict() 和現在的時間比，所以您校正過之後，不用再請 AI 看一次。
"""
import json, os, statistics, sys, time, unicodedata
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lyrics as L

MODEL = 'qwen_aligner'
DIR = os.path.join(L.WEB, '歌曲資料', '檢查')
SR = 16000
PAD = 1.0                             # 每段前後多聽幾秒
LOOK = (1, 2, 3)                      # 檢查三次：一次聽 1 句、2 句、3 句。聽的範圍不同，它聽錯的時候三次的答案就會不一樣
FAR = 0.3                             # 差幾秒以上，算意見不同
SPREAD = 0.4                          # 一起偏掉的字，偏的秒數最多差這麼多，才算「整串移開」


def ready(home):
    return all(os.path.exists(os.path.join(home, *x)) for x in ((MODEL, 'model.safetensors'), ('code', 'qwen_asr', 'modeling_qwen3_asr.py')))


class Aligner:
    """給它一段聲音和這段的歌詞，它回答每個詞從第幾秒到第幾秒，一格 0.08 秒。"""

    def __init__(self, home):
        import torch
        sys.path.insert(0, os.path.join(home, 'code'))
        from qwen_asr import Qwen3ASRConfig, Qwen3ASRForConditionalGeneration, Qwen3ASRProcessor
        from transformers import AutoTokenizer, WhisperFeatureExtractor
        d = os.path.join(home, MODEL)
        self.dev = 'cuda' if torch.cuda.is_available() else 'cpu'
        self.net = Qwen3ASRForConditionalGeneration.from_pretrained(
            d, config=Qwen3ASRConfig.from_pretrained(d), dtype=torch.bfloat16, attn_implementation='sdpa').to(self.dev).eval()
        tok = AutoTokenizer.from_pretrained(d, fix_mistral_regex=True)
        tok.padding_side = 'left'
        self.read = Qwen3ASRProcessor(feature_extractor=WhisperFeatureExtractor.from_pretrained(d), tokenizer=tok)
        self.mark = int(self.net.config.timestamp_token_id)
        self.step = self.net.config.timestamp_segment_time / 1000

    def __call__(self, clips, words, batch=8):
        """clips：幾段聲音；words：每段的詞。回傳每段 [[詞的開始秒數, 把握], …]。"""
        import torch
        out = [None] * len(clips)
        order = sorted(range(len(clips)), key=lambda i: len(clips[i]))       # 長度差不多的放在一起算
        for k in range(0, len(order), batch):
            ids = order[k:k + batch]
            text = ['<|audio_start|><|audio_pad|><|audio_end|>' + ''.join(w + '<timestamp><timestamp>' for w in words[i]) for i in ids]
            with torch.inference_mode():
                x = self.read(text=text, audio=[clips[i] for i in ids], return_tensors='pt', padding=True).to(self.dev).to(self.net.dtype)
                y = self.net.thinker(**x).logits.float()
            for i, a, b in zip(ids, x['input_ids'], y):
                p, t = b[a == self.mark].softmax(-1).max(-1)
                out[i] = [[float(u) * self.step, float(v)] for u, v in zip(t[::2], p[::2])]
        return out


def clean(w):
    """只留文字，標點不給它。"""
    return ''.join(c for c in w if c == "'" or unicodedata.category(c)[0] in 'LN')


def texts(lines):
    return [[u[0] for u in L.units(l)] for l in lines]


def ask(ai, audio, text, times):
    """請第二個 AI 看整首歌。回傳三次檢查的答案，每次都是 [每句 [每個字在第幾秒]]，標點是 None。
    一定要一個字一個字給：一個詞一個詞給的時候，常常晚半秒以上。"""
    out = []
    for n in LOOK:
        rows, clips, words, at = [[None] * len(t) for t in text], [], [], []
        for a in range(0, len(text), n):
            b = min(a + n, len(text))
            ids = [(i, j) for i in range(a, b) for j, c in enumerate(text[i]) if clean(c)]
            lo, hi = max(0, times[a][0] - PAD), times[b - 1][1] + PAD
            clip = audio[int(lo * SR):int(hi * SR)]
            if ids and len(clip) > SR // 2:
                clips.append(clip), words.append([clean(text[i][j]) for i, j in ids]), at.append((lo, ids))
        for (lo, ids), got in zip(at, ai(clips, words)):
            for (i, j), (t, _) in zip(ids, got):
                rows[i][j] = round(lo + t, 2)
        out.append(rows)
    return out


def one(diff):
    """一次檢查、一句的結果。diff：每個字差幾秒（它認為的時間 − 現在的時間）。
    整串字一起偏掉差不多的秒數才算「偏」；順序亂跳是它自己聽不清楚，不能當證據。"""
    n, best = len(diff), (0, 0)
    for a in range(n):
        for b in range(a + 1, n + 1):
            v = diff[a:b]
            if min(abs(x) for x in v) <= FAR or max(v) - min(v) > SPREAD:
                break
            if b - a > best[0]:
                best = (b - a, statistics.median(v))
    if best[0] >= max(min(3, n), 0.4 * n):
        return '偏', best[1]
    return ('同' if sum(abs(x) <= FAR for x in diff) * 2 >= n else '？'), 0


def verdict(looks, now):
    """looks：三次檢查裡，這一句每個字在第幾秒；now：現在的時間。回傳 ('同'、'偏' 或 '？', 差幾秒)。
    差幾秒是正的，表示它認為應該更晚。"""
    got = []
    for row in looks:
        d = [None if x is None else x - y for x, y in zip(row, now)]
        v = [x for x in d[1:] if x is not None]            # 每句第一個字它常放到最前面，不看
        v = v if len(v) >= 2 else [x for x in d if x is not None]
        if v:
            got.append(one(v))
    off = [x for k, x in got if k == '偏']
    if len(off) >= 2 and max(off) - min(off) < SPREAD:     # 至少兩次都說偏了，而且秒數差不多
        return '偏', round(statistics.median(off), 1)
    return ('同' if sum(k == '同' for k, _ in got) >= 2 else '？'), 0


def load(s, lines, tag):
    """讀檢查結果。沒檢查過、換過音檔或歌詞改過，就是 None。"""
    p = os.path.join(DIR, s['stem'] + '.json')
    if not os.path.exists(p):
        return None
    with open(p, encoding='utf-8') as f:
        d = json.load(f)
    return d['三次檢查'] if d.get('音檔') == tag and d.get('歌詞') == [''.join(t) for t in texts(lines)] else None


def tell(looks, times, chars):
    """每句的結果。沒有逐字時間的句子是 None。"""
    return [verdict([x[i] for x in looks], [t[0] + v for v in c[0]]) if c else None for i, (t, c) in enumerate(zip(times, chars))]


def make(home, songs, patches, out=None):
    """檢查這幾首歌並存檔。out：字幕寫在別的資料夾時，檢查結果也放那裡。"""
    import torch, vocals, whisper
    songs = [s for s in songs if os.path.exists(s['srt'])]
    if not songs:
        return
    if not ready(home):
        print('  找不到檢查用的模型（%s），這次沒有檢查。' % MODEL, flush=True)
        return
    print('用第二個 AI 檢查 %d 首歌的時間（每首約 3 秒）…' % len(songs), flush=True)
    ai = Aligner(home)
    for n, s in enumerate(songs, 1):
        t0 = time.time()
        lines, times, tag = L.read_lyrics(s['lyrics'], patches.get(s['stem']))[0], L.read_srt(s['srt']), L.tag(s)
        if len(lines) != len(times):
            print('(%d/%d) %s　字幕和歌詞的句數不同，略過' % (n, len(songs), s['stem']), flush=True)
            continue
        text = texts(lines)
        looks = ask(ai, whisper.load_audio(vocals.vocal_path(home, s)), text, times)
        os.makedirs(out or DIR, exist_ok=True)
        with open(os.path.join(out, s['stem'] + '_檢查.json') if out else os.path.join(DIR, s['stem'] + '.json'), 'w', encoding='utf-8', newline='\n') as f:
            json.dump({'說明': '第二個 AI 認為每個字在整首歌的第幾秒，檢查三次。只用來比對，不會改字幕。', '音檔': tag,
                       '歌詞': [''.join(t) for t in text], '三次檢查': looks}, f, ensure_ascii=False, separators=(',', ':'))
        got = [x[0] if x else '' for x in tell(looks, times, L.read_chars(s, text, tag))]
        print('(%d/%d) %s　%d 句相符，%d 句可能偏了，%d 句它聽不清楚，%.0f 秒' % (n, len(songs), s['stem'], got.count('同'), got.count('偏'), got.count('？'), time.time() - t0), flush=True)
    del ai
    torch.cuda.empty_cache()


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    home, names = sys.argv[1], sys.argv[2:]
    songs = [s for s in L.find_songs()[0] if s['stem'] in names]
    import vocals
    vocals.make(home, songs)
    make(home, songs, L.load_patches())


if __name__ == '__main__':
    main()
