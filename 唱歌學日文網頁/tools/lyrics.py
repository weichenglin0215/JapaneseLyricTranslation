"""歌詞檔讀取與配對（只用 Python 內建功能）。

把 *_混和歌詞.txt 讀成一句一句的資料，並且：
  1. 把假名與羅馬拼音逐字配對（み→mi、お→o …）
  2. 替漢字原文算出上方要標的假名
"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WEB = os.path.join(ROOT, '唱歌學日文網頁')
PATCH_FILE = os.path.join(WEB, 'tools', '歌詞補正.json')
AUDIO_EXT = ('.m4a', '.mp3', '.wav', '.flac', '.ogg')

# ---------- 假名讀音表 ----------
READ = {}
for _c, _ks in {'': 'あいうえお', 'k': 'かきくけこ', 's': 'さしすせそ', 't': 'たちつてと', 'n': 'なにぬねの', 'h': 'はひふへほ',
                'm': 'まみむめも', 'r': 'らりるれろ', 'g': 'がぎぐげご', 'z': 'ざじずぜぞ', 'd': 'だぢづでど', 'b': 'ばびぶべぼ',
                'p': 'ぱぴぷぺぽ'}.items():
    for _k, _v in zip(_ks, 'aiueo'):
        READ[_k] = [_c + _v]
READ.update({'し': ['shi'], 'ち': ['chi'], 'つ': ['tsu'], 'ふ': ['fu', 'hu'], 'じ': ['ji'], 'ぢ': ['ji'], 'づ': ['zu'], 'や': ['ya'],
             'ゆ': ['yu'], 'よ': ['yo'], 'わ': ['wa'], 'を': ['o', 'wo'], 'ん': ['n', 'm'], 'は': ['ha', 'wa'], 'へ': ['he', 'e'],
             'ぁ': ['a'], 'ぃ': ['i'], 'ぅ': ['u'], 'ぇ': ['e'], 'ぉ': ['o'], 'ゔ': ['vu'], 'っ': ['*'],
             'ー': ['', 'ー', 'a', 'i', 'u', 'e', 'o'], 'う': ['u', 'o']})
SMALL = {'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o'}
FOREIGN = {'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo', 'てぃ': 'ti', 'でぃ': 'di', 'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo',
           'しぇ': 'she', 'ちぇ': 'che', 'じぇ': 'je', 'とぅ': 'tu'}


def hira(s):
    return ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)


def expand(s):
    """把重複記號展開：あゝ→ああ、たゞ→ただ。"""
    out = ''
    for c in s:
        if c in 'ゝヽ' and out:
            c = out[-1]
        elif c in 'ゞヾ' and out:
            c = chr(ord(out[-1]) + 1)
        out += c
    return out


def is_kana(c):
    return 'ぁ' <= c <= 'ゖ' or 'ァ' <= c <= 'ヺ' or c == 'ー'


def is_latin(c):
    return c.isascii() and (c.isalnum() or c == "'")


def _readings(k, i):
    two = k[i:i + 2]
    if two in FOREIGN:
        yield 2, [FOREIGN[two]]
    if len(two) == 2 and two[1] in SMALL and two[0] in READ:
        r, v = READ[two[0]][0], SMALL[two[1]]
        yield 2, [r[:-1] + v if r in ('shi', 'chi', 'ji') else r[:-1] + 'y' + v]
    if k[i] in READ:
        yield 1, READ[k[i]]


def _ends(k, i, chunk):
    """假名從位置 i 開始，哪些結束位置剛好讀作 chunk。"""
    todo, seen, out = [(i, 0)], set(), set()
    while todo:
        a, b = todo.pop()
        if (a, b) in seen:
            continue
        seen.add((a, b))
        if b == len(chunk) and a > i:
            out.add(a)
        if a < len(k):
            for n, rs in _readings(k, a):
                for r in rs:
                    if r == '*':                       # 促音っ＝重複下一個子音
                        if b < len(chunk):
                            todo.append((a + 1, b + 1))
                    elif chunk.startswith(r, b):
                        todo.append((a + n, b + len(r)))
    return sorted(out)


def pair(kana, roma):
    """回傳 [[ [假名, 拼音], … ](一個詞), …]；配不起來時回傳 None。"""
    units, disp = [], []            # units：比對用；disp：顯示用
    breaks = set()
    i = 0
    while i < len(kana):
        c = kana[i]
        if c.isspace():
            breaks.add(len(units)); i += 1
        elif is_latin(c):
            j = i
            while j < len(kana) and is_latin(kana[j]):
                j += 1
            units.append('A' + kana[i:j].lower()); disp.append(kana[i:j]); i = j
        elif is_kana(c):
            units.append(hira(c)); disp.append(c); i += 1
        else:                       # 標點：併到前一個字後面
            if disp:
                disp[-1] += c
            else:
                units.append('P'); disp.append(c)
            i += 1
    found = list(re.finditer(r"[A-Za-z0-9'ー]+", roma))
    chunks = [m.group() for m in found]
    spaced = {n for n, m in enumerate(found) if n and re.search(r'\s', roma[found[n - 1].end():m.start()])}
    memo = {}

    def go(u, c):
        if u == len(units):
            return [] if c == len(chunks) else None
        if (u, c) in memo:
            return memo[u, c]
        memo[u, c] = None
        if units[u] == 'P':
            r = go(u + 1, c)
            res = None if r is None else [(u, u + 1, '')] + r
        elif units[u][0] == 'A':
            res = None
            if c < len(chunks) and chunks[c].lower() == units[u][1:]:
                r = go(u + 1, c + 1)
                res = None if r is None else [(u, u + 1, '')] + r
        else:
            res = None
            if c < len(chunks):
                e = u
                while e < len(units) and units[e][0] not in 'AP':
                    e += 1
                run = ''.join(units[u:e])
                for n in _ends(run, 0, chunks[c].lower()):
                    r = go(u + n, c + 1)
                    if r is not None:
                        res = [(u, u + n, chunks[c])] + r
                        break
        memo[u, c] = res
        return res

    got = go(0, 0)
    if got is None:
        return None
    words, n = [[]], 0
    for a, b, r in got:                 # 假名或拼音任一邊有空格，就當成另一個詞
        if (a in breaks or (n in spaced and units[a] != 'P')) and words[-1]:
            words.append([])
        n += units[a] != 'P'
        words[-1].append([''.join(disp[a:b]), r])
    return [w for w in words if w]


def furigana(orig, kana):
    """回傳 [[文字, 上方假名或空字串], …]；推不出來時回傳 None。"""
    target = re.sub(r'[^ぁ-ゖー]', '', hira(kana))
    parts = re.findall(r'[ぁ-ゖァ-ヺーゝゞヽヾ]+|[一-龯々〆ヶ0-9０-９]+|[^ぁ-ゖァ-ヺーゝゞヽヾ一-龯々〆ヶ0-9０-９]+', orig)
    pat, groups = '', []
    for p in parts:
        if re.match(r'[ぁ-ゖァ-ヺーゝゞヽヾ]', p):
            pat += ''.join('[ぁあ]' if ch in 'ぁあ' else re.escape(ch) for ch in hira(expand(p)))
            groups.append(False)
        elif re.match(r'[一-龯々〆ヶ0-9０-９]', p):
            pat += '([ぁ-ゖー]+?)'; groups.append(True)
        else:
            groups.append(False)
    m = re.fullmatch(pat, target)
    if not m:
        return None
    g = iter(m.groups())
    return [[p, next(g) if k else ''] for p, k in zip(parts, groups)]


# ---------- 讀歌詞檔 ----------
COUNT = re.compile(r'\s*[(（]\d+[)）][\d)）\s]*$')
ROMA = re.compile(r"^[A-Za-z0-9'’ー\-\s,.!?…・~〜～、。！？「」()（）&]+$")


def is_roma(s):
    return bool(ROMA.match(s)) and not any(is_kana(c) and c != 'ー' for c in s)


def load_patches():
    if not os.path.exists(PATCH_FILE):
        return {}
    with open(PATCH_FILE, encoding='utf-8') as f:
        return json.load(f)


def read_lyrics(path, patch=None):
    """回傳 ([{o 原文, k 假名, r 拼音, z 中文}], [問題說明])。"""
    with open(path, encoding='utf-8-sig') as f:
        text = f.read().replace('\r\n', '\n')
    for old, new in (patch or {}).get('取代', []):
        text = text.replace(old, new)
    head = (patch or {}).get('開頭加入', [])
    if head and not text.lstrip().startswith(head[0].split('\n')[0]):
        text = '\n\n'.join(head) + '\n\n' + text
    extra = (patch or {}).get('補假名', {})
    lines, notes = [], []
    blocks = [[x.strip() for x in b.split('\n') if x.strip()] for b in re.split(r'\n\s*\n', text.strip())]
    three = any(len(b) == 3 and is_roma(b[1]) for b in blocks)
    for b in blocks:
        b = [COUNT.sub('', x) for x in b]
        if len(b) >= 4 and is_roma(b[2]):
            o, k, r, z = b[:4]
        elif len(b) == 3 and is_roma(b[1]):
            o, r, z = b
            k = extra.get(o, '')
            if not k:
                notes.append('缺假名：' + o)
        elif len(b) == 1 and is_roma(b[0]) and not three:
            o = k = r = z = b[0]                       # 整句英文
        else:
            if not three:
                notes.append('看不懂的段落：' + ' / '.join(b))
            continue
        lines.append({'o': o, 'k': k, 'r': r, 'z': z})
    keep = (patch or {}).get('只用前幾句')
    lines = lines[:keep] if keep and len(lines) > keep else lines
    sung = (patch or {}).get('實際唱法')                 # 錄音裡重複唱的段落：數字＝歌詞檔第幾句，文字＝另外加的一句
    if sung and len(lines) == sung['原檔句數']:
        lines = [dict(lines[x - 1]) if isinstance(x, int) else dict(zip('okrz', x.split('\n'))) for x in sung['順序']]
    return lines, notes


def find_songs():
    """找出所有「有歌詞、也有音檔」的歌。"""
    songs, lonely = [], []
    for artist in sorted(os.listdir(ROOT)):
        d = os.path.join(ROOT, artist)
        if artist.startswith('.') or not os.path.isdir(d) or os.path.samefile(d, WEB):
            continue
        names = sorted(os.listdir(d))
        used = set()
        for n in names:
            m = re.match(r'(.+?)[_＿]混和歌詞\.txt$', n)
            if not m:
                continue
            stem = m.group(1)
            audio = next((stem + e for e in AUDIO_EXT if stem + e in names), None)
            if audio:
                used.add(audio)
                title = stem[len(artist) + 1:] if stem.startswith(artist + '_') else stem
                songs.append({'artist': artist, 'stem': stem, 'title': title, 'dir': d, 'audio': os.path.join(d, audio),
                              'lyrics': os.path.join(d, n), 'srt': os.path.join(d, stem + '_字幕.srt')})
            else:
                lonely.append('有歌詞沒有音檔：%s/%s' % (artist, n))
        lonely += ['有音檔沒有歌詞：%s/%s' % (artist, n) for n in names if n.lower().endswith(AUDIO_EXT) and n not in used]
    return songs, lonely


# ---------- 字幕檔 ----------
def ts(t):
    ms = max(0, int(round(t * 1000)))
    return '%02d:%02d:%02d,%03d' % (ms // 3600000, ms // 60000 % 60, ms // 1000 % 60, ms % 1000)


def write_srt(path, lines, times):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        for i, (l, (s, e)) in enumerate(zip(lines, times), 1):
            body = [l['o']] + ([l['k'], l['r']] if l['r'] != l['o'] else []) + ([l['z']] if l['z'] != l['o'] else [])
            f.write('%d\n%s --> %s\n%s\n\n' % (i, ts(s), ts(e), '\n'.join(x for x in body if x)))


def read_srt(path):
    with open(path, encoding='utf-8-sig') as f:
        text = f.read()
    out = []
    for m in re.finditer(r'(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)', text):
        g = [int(x) for x in m.groups()]
        out.append((g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000, g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000))
    return out
