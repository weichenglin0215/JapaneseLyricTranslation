"""中文歌要用的兩件事：每個字怎麼唸（漢語拼音，對時間用，不會出現在字幕裡）、聽寫的內容像不像歌詞。
只有 AI 用的 Python 會用到（需要 pypinyin、opencc）。"""
import re
from difflib import SequenceMatcher
import opencc
from pypinyin import Style, lazy_pinyin

SIMPLE = opencc.OpenCC('t2s')               # pypinyin 的詞庫是簡體，先轉成簡體，多音字才比較準
# 英文和數字照唱出來的發音拼
SAY = {'7-11': 'sevenileven', 'cd': 'sidi', 'k': 'kei', 'ok': 'oukei', 'ko': 'keiou', 'hey': 'hei', 'ho': 'hou', 'my': 'mai', 'love': 'lav',
       'bye-bye': 'baibai', 'music': 'miuzik'}
DIGIT = dict(zip('0123456789', 'ling yi er san si wu liu qi ba jiu'.split()))


def sounds(us):
    """us：一句的每個字（lyrics.units 的結果）。回傳每個字的拼音字母，沒有聲音的是空字串。"""
    word = [re.sub(r"[^A-Za-z0-9'\-一-龯]", '', u[0]) for u in us]
    han = [w if re.match('[一-龯]', w) else '，' for w in word]         # 整句一起查，多音字要看前後的字
    py = lazy_pinyin(SIMPLE.convert(''.join(han)), style=Style.NORMAL, v_to_u=False, errors=lambda x: list(x))
    if len(py) != len(us):                                              # 對不上就一個字一個字查
        py = [lazy_pinyin(SIMPLE.convert(h), style=Style.NORMAL)[0] for h in han]
    out = []
    for w, h, p in zip(word, han, py):
        if h == '，':
            w = w.lower()
            p = SAY.get(w) or ''.join(DIGIT.get(c, c) for c in w)
        out.append(re.sub('[^a-z]', '', p.replace('ü', 'u').lower()) if h == '，' else re.sub('[^a-z]', '', re.sub('[üv]', 'u', p)))
    return out


def spell(text):
    """聽寫的內容或歌詞 → 拼音清單。同音的字、簡體繁體都會一樣。"""
    text = SIMPLE.convert(re.sub(r"[^A-Za-z0-9一-龯]+", ' ', text).lower())
    return [x for p in lazy_pinyin(text, style=Style.NORMAL, errors=lambda x: re.findall(r'[a-z]+|\d', x)) for x in [re.sub('[^a-z0-9]', '', re.sub('[üv]', 'u', p) if len(p) > 1 else p)] if x]


def alike(line, heard):
    """聽到的內容涵蓋這句歌詞的比例（0~1），比的是發音。"""
    a, b = spell(line), spell(heard)
    return sum(m.size for m in SequenceMatcher(None, a, b, False).get_matching_blocks()) / max(1, len(a))
