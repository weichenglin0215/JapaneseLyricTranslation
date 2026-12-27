"""把歌手資料夾裡的歌整理成網頁讀得懂的資料。由「更新歌曲.bat」執行。

用法：python build_songs.py [歌手資料夾 …]
後面有寫歌手資料夾時，只處理那幾個資料夾；不寫就是全部。
"""
import base64, hashlib, json, os, re, subprocess, sys
from array import array
from concurrent.futures import ThreadPoolExecutor
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
import lyrics as L

DATA = os.path.join(L.WEB, '歌曲資料')
COVER, WAVE, AI = (os.path.join(DATA, x) for x in ('封面', '聲波', 'AI時間'))
WAVE_RATE = 20                        # 每秒幾個聲波點
CFG = os.path.join(L.WEB, 'tools', '設定.json')
BOOK = os.path.join(DATA, '音檔紀錄.json')  # 記住每首歌上次用的是哪個音檔，換過才知道


def need_ai(songs):
    todo = [s['stem'] for s in songs if not os.path.exists(s['srt'])]
    if not todo:
        return
    print('有 %d 首歌還沒有字幕檔，開始用 AI 分析（每首約 10～60 秒）：' % len(todo), flush=True)
    cfg = json.load(open(CFG, encoding='utf-8')) if os.path.exists(CFG) else {}
    py, model = cfg.get('AI用的Python', ''), cfg.get('Whisper模型', '')
    if not (os.path.exists(py) and os.path.exists(model)):
        print('  找不到 AI 工具，先略過。請檢查 tools/設定.json 裡的兩個路徑。')
        return
    r = subprocess.run([py, '-I', '-B', '-W', 'ignore', os.path.join(L.WEB, 'tools', 'analyze.py'), model] + todo)
    if r.returncode:
        print('  AI 分析沒有完成，沒有字幕檔的歌會先略過。')


def md5(path):
    with open(path, 'rb') as f:
        return hashlib.md5(f.read()).hexdigest()


def sound_md5(path):
    """只看聲音本身（不含歌名標籤與封面圖），改標籤不會被當成換了音檔。"""
    r = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-map', '0:a:0', '-c', 'copy', '-f', 'md5', '-'], capture_output=True)
    return r.stdout.decode().strip()


def prepare(s, old):
    """準備一首歌的封面與聲波。用內容比對音檔有沒有換過：換上的檔案日期可能更舊，看日期不可靠。
    回傳 (封面, 長度, 聲波, 字幕時間是不是舊音檔的, 新紀錄)。"""
    now = {'音檔': md5(s['audio']), '字幕': md5(s['srt']), '聲音': old.get('聲音', '')}
    redo = old.get('音檔') != now['音檔']
    if redo:
        now['聲音'] = sound_md5(s['audio'])
    # 字幕檔更新過，就當作已經配合現在的音檔
    now['字幕配合的聲音'] = old['字幕配合的聲音'] if old.get('字幕') == now['字幕'] else now['聲音']
    now['有封面'], c = cover(s, redo, old.get('有封面'))
    dur, wv = wave(s, redo)
    return c, dur, wv, now['字幕配合的聲音'] != now['聲音'], now


def cover(s, redo, had):
    out = os.path.join(COVER, s['stem'] + '.jpg')
    if redo or had is None or (had and not os.path.exists(out)):
        pic = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', s['audio'], '-an', '-frames:v', '1', '-q:v', '3', '-f', 'mjpeg', '-'],
                             capture_output=True).stdout
        had = bool(pic)
        if pic:
            with open(out, 'wb') as f:
                f.write(pic)
    return had, out if had else None


def wave(s, redo):
    out = os.path.join(WAVE, s['stem'] + '.txt')
    if redo or not os.path.exists(out):
        raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', s['audio'], '-vn', '-af',
                              'aformat=channel_layouts=mono,highpass=f=200,lowpass=f=4000', '-ar', '8000', '-f', 's16le', '-'],
                             capture_output=True).stdout
        a = array('h', raw[:len(raw) // 2 * 2])
        n = 8000 // WAVE_RATE
        pk = [max(max(a[i:i + n]), -min(a[i:i + n])) for i in range(0, len(a) - n, n)]
        top = sorted(pk)[int(len(pk) * .995)] or 1
        with open(out, 'w') as f:
            f.write('%.2f\n' % (len(a) / 8000))
            f.write(base64.b64encode(bytes(min(255, int(255 * p / top)) for p in pk)).decode())
    with open(out) as f:
        dur, b64 = f.read().split('\n')[:2]
    return float(dur), b64


def url(path):
    return os.path.relpath(path, L.WEB).replace(os.sep, '/')


def main():
    for d in (COVER, WAVE, AI):
        os.makedirs(d, exist_ok=True)
    songs, lonely = L.find_songs()
    if sys.argv[1:]:
        songs = [s for s in songs if s['artist'] in sys.argv[1:]]
        lonely = [x for x in lonely if any('：%s/' % a in x.replace(os.sep, '/') for a in sys.argv[1:])]
    need_ai(songs)
    patches, out, warn = L.load_patches(), [], []
    book = {}
    if os.path.exists(BOOK):
        with open(BOOK, encoding='utf-8') as f:
            book = json.load(f)
    ready = [s for s in songs if os.path.exists(s['srt'])]
    with ThreadPoolExecutor(4) as pool:
        made = dict(zip([s['stem'] for s in ready], pool.map(lambda s: prepare(s, book.get(s['stem'], {})), ready)))
    book.update({k: v[4] for k, v in made.items()})
    with open(BOOK, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(book, f, ensure_ascii=False, indent=1)
    for s in songs:
        lines, notes = L.read_lyrics(s['lyrics'], patches.get(s['stem']))
        warn += ['%s：%s' % (s['stem'], x) for x in notes]
        if not os.path.exists(s['srt']):
            warn.append('%s：沒有字幕檔，先不放進網頁' % s['stem'])
            continue
        c, dur, wv, stale, _ = made[s['stem']]
        if stale:
            warn.append('%s：音檔換過了，字幕時間還是配合舊音檔的。把字幕檔移走再執行一次，就會重新分析。' % s['stem'])
        times = L.read_srt(s['srt'])
        if len(times) != len(lines):
            warn.append('%s：字幕 %d 句、歌詞 %d 句，數量不同。刪掉字幕檔再執行一次就會重新分析。' % (s['stem'], len(times), len(lines)))
            continue
        ai_path = os.path.join(AI, s['stem'] + '.json')
        ai = json.load(open(ai_path, encoding='utf-8')) if os.path.exists(ai_path) else []
        ai = ai if len(ai) == len(lines) else []
        rows = []
        for i, (l, (a, b)) in enumerate(zip(lines, times)):
            words = L.pair(l['k'], l['r']) if l['k'] else None
            if words is None:                              # 配不起來：整行顯示，不逐字
                words = [[[l['k'] or l['o'], l['r'] if l['r'] != l['k'] else '']]]
                if l['r'] != l['k']:
                    warn.append('%s 第 %d 句：假名與拼音對不上' % (s['stem'], i + 1))
            fur = L.furigana(l['o'], l['k']) or [[l['o'], '']]
            row = {'s': a, 'e': b, 'o': fur, 'k': words, 'z': l['z']}
            if ai:
                row['a'] = ai[i]
            rows.append(row)
        out.append({'id': s['stem'], 'title': s['title'], 'artist': s['artist'], 'audio': url(s['audio']),
                    'cover': url(c) if c else '', 'srt': os.path.basename(s['srt']), 'dur': dur, 'rate': WAVE_RATE, 'wave': wv, 'lines': rows})
    with open(os.path.join(DATA, 'songs.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('// 這個檔案由「更新歌曲.bat」自動產生，請勿手動修改\nwindow.SONGS=[\n')
        f.write(',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in out))
        f.write('\n];\n')
    print('完成：網頁裡有 %d 首歌、%d 句歌詞。' % (len(out), sum(len(x['lines']) for x in out)))
    for x in warn:
        print('  注意 ', x)
    for x in lonely:
        print('  略過 ', x)


main()
