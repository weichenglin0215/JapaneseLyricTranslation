"""歌詞檔讀取與配對（只用 Python 內建功能）。

日文歌：把 *_混和歌詞.txt 讀成一句一句的資料，並且
  1. 把假名與羅馬拼音逐字配對（み→mi、お→o …）
  2. 替漢字原文算出上方要標的假名
中文歌：讀 歌手_歌名.txt，一行就是一句，只有繁體中文。
"""
import hashlib, json, os, re, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WEB = os.path.join(ROOT, '唱歌學日文網頁')
PATCH_FILE = os.path.join(WEB, 'tools', '歌詞補正.json')
AUDIO_EXT = ('.m4a', '.mp3', '.wav', '.flac', '.ogg')
PARTS = {'人聲': '_人聲.mp3', '伴奏': '_伴奏.mp3', '主唱': '_主唱.mp3', '和聲伴奏': '_和聲伴奏.mp3'}      # 分離後存在歌曲旁邊的檔案
MIXES = {'主唱50%': '_主唱50.mp3', '主唱25%': '_主唱25.mp3'}      # 主唱變小聲的版本，放在 歌曲資料/混音，歌手資料夾才不會太亂
LEAD = ('主唱', '和聲伴奏', *MIXES)                              # 要多一個模型，把主唱和和聲分開才做得出來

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


def zh_words(text):
    """中文：一個字一格，英文和數字一個詞一格，標點跟著前一個字，空格分開成不同的詞。拼音是空的。"""
    out = []
    for part in text.split():
        w, head = [], ''                                   # head：開頭的標點，跟著後面那個字
        for m in re.finditer(r"[A-Za-z0-9][A-Za-z0-9'\-]*|.", part):
            c = m.group()
            if c[0].isalnum():
                w.append([head + c, '']); head = ''
            elif w:
                w[-1][0] += c
            else:
                head += c
        if w:
            out.append(w)
    return out


def words(l):
    """一句歌詞切成畫面上一格一格的字：[[ [假名, 拼音], … ](一個詞), …]。配不起來時整行當一格。"""
    if l.get('lang') == 'zh':
        return zh_words(l['o'])
    return (pair(l['k'], l['r']) if l['k'] else None) or [[[l['k'] or l['o'], l['r'] if l['r'] != l['k'] else '']]]


def units(l):
    """同上，但不分詞。逐字時間就是照這個順序存。"""
    return [u for w in words(l) for u in w]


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
HEADING = re.compile(r'^日文歌詞[+＋].*[：:][ \t]*$', re.M)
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
    if not path.endswith('混和歌詞.txt'):
        return sung(read_zh(text), patch), []
    head = (patch or {}).get('開頭加入', [])
    if head and not text.lstrip().startswith(head[0].split('\n')[0]):
        text = '\n\n'.join(head) + '\n\n' + text
    text = HEADING.split(text)[-1]                       # 有些檔前面多一段純日文歌詞，從「日文歌詞+…：」標題之後才開始讀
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
    return sung(lines, patch), notes


def sung(lines, patch):
    """照錄音裡實際唱的順序排。歌詞檔只寫一次、錄音裡重複唱的段落，寫在 歌詞補正.json：數字＝歌詞檔第幾句，文字＝另外加的一句。"""
    keep = (patch or {}).get('只用前幾句')
    lines = lines[:keep] if keep and len(lines) > keep else lines
    way = (patch or {}).get('實際唱法')
    if way and len(lines) == way['原檔句數']:
        lines = [dict(lines[x - 1]) if isinstance(x, int) else zh_line(x) if lines[0].get('lang') else dict(zip('okrz', x.split('\n'))) for x in way['順序']]
    return lines


def zh_line(text):
    return {'o': text, 'k': '', 'r': '', 'z': text, 'lang': 'zh'}


def read_zh(text):
    """中文歌詞：一行一句。重複記號（＃＊★●）、「歌名---歌手」的標題、間奏的 music、對唱的「張:」「莫:」都不是唱出來的，拿掉。"""
    out = []
    for x in text.split('\n'):
        if re.search(r'-{3,}', x) or x.strip().lower() == 'music':
            continue
        x = re.sub(r'^\s*[一-龯]{1,3}[:：]', '', x)
        x = ' '.join(re.sub(r'[\[\]【】#＃*＊★☆●○◎．\u3000]', ' ', x).split())
        if any(c.isalnum() for c in x):
            out.append(zh_line(x))
    return out


def is_zh(path):
    """純中文的歌詞檔：有字，而且完全沒有假名。"""
    with open(path, encoding='utf-8-sig', errors='replace') as f:
        text = f.read()
    return any('一' <= c <= '龯' for c in text) and not any(is_kana(c) and c != 'ー' for c in text)


def find_songs():
    """找出所有「有歌詞、也有音檔」的歌。"""
    songs, lonely = [], []
    for artist in sorted(os.listdir(ROOT)):
        d = os.path.join(ROOT, artist)
        if artist.startswith('.') or artist == '錄音' or not os.path.isdir(d) or os.path.samefile(d, WEB):
            continue
        names = sorted(os.listdir(d))
        used, sound = set(), {}
        for n in names:                                    # 副檔名大寫的（.MP3）也要認得
            if n.lower().endswith(AUDIO_EXT) and not n.endswith(tuple(PARTS.values())):
                sound.setdefault(os.path.splitext(n)[0], n)
        mixed = {m.group(1) for m in (re.match(r'(.+?)[_＿]混和歌詞\.txt$', n) for n in names) if m}
        for n in names:
            m = re.match(r'(.+?)[_＿]混和歌詞\.txt$', n)
            stem = m.group(1) if m else n[:-4] if n.endswith('.txt') else ''
            if not stem or not m and (stem in mixed or stem not in sound or not is_zh(os.path.join(d, n))):
                continue
            audio = sound.get(stem)
            if audio:
                used.add(audio)
                title = stem[len(artist) + 1:] if stem.startswith(artist + '_') else stem
                songs.append({'artist': artist, 'stem': stem, 'title': title, 'lang': 'ja' if m else 'zh', 'dir': d, 'audio': os.path.join(d, audio),
                              'lyrics': os.path.join(d, n), 'srt': os.path.join(d, stem + '_字幕.srt'),
                              'chars': os.path.join(d, stem + '_逐字.json')})
            else:
                lonely.append('有歌詞沒有音檔：%s/%s' % (artist, n))
        lonely += ['有音檔沒有歌詞：%s/%s' % (artist, n) for n in names
                   if n.lower().endswith(AUDIO_EXT) and not n.endswith(tuple(PARTS.values())) and n not in used]
    return sorted(songs, key=lambda s: s['lang'] == 'zh'), lonely      # 日文歌在前，中文歌在後


# ---------- 人聲與伴奏檔 ----------
def tag(s):
    """音檔內容的代碼，用來知道音檔有沒有換過。"""
    with open(s['audio'], 'rb') as f:
        return hashlib.md5(f.read()).hexdigest()[:8]


def part_path(s, kind):
    return os.path.join(WEB, '歌曲資料', '混音', s['stem'] + MIXES[kind]) if kind in MIXES else os.path.join(s['dir'], s['stem'] + PARTS[kind])


def part_mark(t):
    """寫在分離出來的檔案標籤裡的記號：這個檔是從哪個音檔分離出來的。"""
    return 'separated-from-' + t


def parts_todo(s):
    """還沒有、或音檔換過要重做的項目。沒有記號的檔是使用者自己放的，直接拿來用，不會蓋掉。"""
    out, t = [], None
    for kind in (*PARTS, *MIXES):
        p = part_path(s, kind)
        if os.path.exists(p):
            with open(p, 'rb') as f:
                head = f.read(4096)
            if b'separated-from-' not in head:
                continue
            t = t or tag(s)
            if part_mark(t).encode() in head:
                continue
        out.append(kind)
    return out


# ---------- 字幕檔 ----------
def ts(t):
    ms = max(0, int(round(t * 1000)))
    return '%02d:%02d:%02d,%03d' % (ms // 3600000, ms // 60000 % 60, ms // 1000 % 60, ms % 1000)


def rename(old, new):
    """寫完的檔案換成正式檔名。OneDrive 或防毒軟體正在看這個檔案時會被擋住，最多等 30 秒。"""
    for _ in range(120):
        try:
            return os.replace(old, new)
        except PermissionError:
            time.sleep(0.25)
    os.replace(old, new)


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


# ---------- 逐字時間檔 ----------
CHARS_NOTE = '每個字開口的時間，數字是「距離這句開始幾秒」。這句的開始時間以 _字幕.srt 為準，所以改了開始時間，整句的字會一起移動。有第三個數字的，是手動改過的字，第三個數字是 AI 原本算的時間。'


def write_chars(path, t, text, rows):
    """text：每句的字；rows：每句 (現在的時間, AI 算的時間)，都是距離這句開始幾秒。一句一行，手動改過的字才多記 AI 的時間。"""
    body = ',\n'.join('  ' + json.dumps([[c, v] if v == a else [c, v, a] for c, v, a in zip(cs, *row)], ensure_ascii=False, separators=(',', ':'))
                      for cs, row in zip(text, rows))
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('{\n "說明": %s,\n "音檔": "%s",\n "句": [\n%s\n ]\n}\n' % (json.dumps(CHARS_NOTE, ensure_ascii=False), t, body))


def read_chars(s, text, t):
    """回傳每句 (現在的時間, AI 算的時間)；手動改過的字，兩個才會不同。沒有、音檔換過、或那一句的歌詞改過，就是 None。"""
    if not os.path.exists(s['chars']):
        return [None] * len(text)
    with open(s['chars'], encoding='utf-8') as f:
        d = json.load(f)
    if d.get('音檔') != t:
        return [None] * len(text)
    rows = d['句']
    # 歌詞中間加了一句或刪了一句時，後面的句子仍然認得出來
    out, at = [], 0
    for i, a in enumerate(text):
        k = next((k for k in range(at, len(rows)) if [x[0] for x in rows[k]] == a), None) if len(rows) != len(text) else i
        ok = k is not None and [x[0] for x in rows[k]] == a
        out.append(([x[1] for x in rows[k]], [x[-1] for x in rows[k]]) if ok else None)
        at = k + 1 if ok else at
    return out
