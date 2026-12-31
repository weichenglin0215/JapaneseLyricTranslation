"""把歌手資料夾裡的歌整理成網頁讀得懂的資料。由「更新歌曲.bat」執行。

用法：python build_songs.py [歌手資料夾 …]
後面有寫歌手資料夾時，只處理那幾個資料夾；不寫就是全部。

      python build_songs.py --重新定位 <歌名> [<歌名> …]
請 AI 重新算那幾首歌的時間，再更新網頁。使用者調過的句子和字會保留。歌名寫「全部」就是每一首。
"""
import base64, hashlib, json, os, re, subprocess, sys
from array import array
from concurrent.futures import ThreadPoolExecutor
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
import check, lyrics as L, pitch

DATA = os.path.join(L.WEB, '歌曲資料')
COVER, WAVE, AI = (os.path.join(DATA, x) for x in ('封面', '聲波', 'AI時間'))
WAVE_RATE = 20                        # 每秒幾個聲波點
REPORT = os.path.join(DATA, '字幕檢查結果.txt')
CFG = os.path.join(L.WEB, 'tools', '設定.json')
BOOK = os.path.join(DATA, '音檔紀錄.json')  # 記住每首歌上次用的是哪個音檔，換過才知道


def pick_songs(songs, names):
    """使用者打的歌名 → 歌。可以只打歌名（難破船），或「歌手_歌名」（中森明菜_難破船）。"""
    out = []
    for n in names:
        hit = songs if n == '全部' else [s for s in songs if n in (s['stem'], s['title'])]
        if not hit:
            like = [s['stem'] for s in songs if n in s['stem']]
            sys.exit('找不到「%s」這首歌。%s' % (n, '您是不是要找：' + '、'.join(like) if like else '請照歌手資料夾裡的檔名打，不用打副檔名。'))
        if len(hit) > 1 and n != '全部':
            sys.exit('「%s」有 %d 首，請連歌手一起打：%s' % (n, len(hit), '、'.join(s['stem'] for s in hit)))
        out += [s for s in hit if s not in out]
    return out


def need_ai(songs, again=()):
    """還沒有字幕檔的歌，和指定要重新定位的歌（again），請 AI 分析。"""
    for todo, extra, text in (([s['stem'] for s in songs if not os.path.exists(s['srt'])], [], '有 %d 首歌還沒有字幕檔，開始用 AI 分析（每首約 10～60 秒）：'),
                              ([s['stem'] for s in again if os.path.exists(s['srt'])], ['--重新定位'], '重新定位 %d 首歌（每首約 5 秒）：')):
        if todo:
            print(text % len(todo), flush=True)
            run_ai(extra + todo)


def run_ai(args):
    cfg = json.load(open(CFG, encoding='utf-8')) if os.path.exists(CFG) else {}
    py, model = cfg.get('AI用的Python', ''), cfg.get('Whisper模型', '')
    if not (os.path.exists(py) and os.path.exists(model)):
        print('  找不到 AI 工具，先略過。請檢查 tools/設定.json 裡的兩個路徑。')
        return
    r = subprocess.run([py, '-I', '-B', '-W', 'ignore', os.path.join(L.WEB, 'tools', 'analyze.py'), model] + args)
    if r.returncode:
        print('  AI 分析沒有完成。沒有字幕檔的歌會先略過，已經有的維持原樣。')


def need_split(songs):
    """主唱、和聲、音樂分開的檔案：還沒有的歌才分離。"""
    cfg = json.load(open(CFG, encoding='utf-8')) if os.path.exists(CFG) else {}
    py, home = cfg.get('AI用的Python', ''), cfg.get('人聲與對齊模型', '')
    lead = os.path.isdir(os.path.join(home, 'karaoke'))    # 沒有分開主唱與和聲的模型，就只做人聲、伴奏
    todo = [s['stem'] for s in songs if any(lead or k not in L.LEAD for k in L.parts_todo(s))]
    if not todo:
        return
    if not (os.path.exists(py) and os.path.isdir(os.path.join(home, 'separation'))):
        print('有 %d 首歌還沒有主唱、人聲、伴奏檔，但找不到人聲分離模型（路徑在 tools/設定.json），先略過。' % len(todo))
        return
    print('有 %d 首歌要分離主唱、和聲與音樂（每首約 20～30 秒）：' % len(todo), flush=True)
    r = subprocess.run([py, '-I', '-B', '-W', 'ignore', os.path.join(L.WEB, 'tools', 'vocals.py'), home] + todo)
    if r.returncode:
        print('  人聲分離沒有完成，這些歌先只能播放原曲。')


def need_chars(songs, patches):
    """每個字的時間：還沒有逐字檔、或歌詞改過的歌才分析。已經有的句子不會動到。"""
    todo = []
    for s in songs:
        lines = L.read_lyrics(s['lyrics'], patches.get(s['stem']))[0]
        if len(lines) == len(L.read_srt(s['srt'])) and None in L.read_chars(s, [[u[0] for u in L.units(l)] for l in lines], L.tag(s)):
            todo.append(s['stem'])
    if not todo:
        return
    cfg = json.load(open(CFG, encoding='utf-8')) if os.path.exists(CFG) else {}
    py, home = cfg.get('AI用的Python', ''), cfg.get('人聲與對齊模型', '')
    if not (os.path.exists(py) and all(os.path.exists(os.path.join(home, x)) for x in ('separation', 'mms_fa'))):
        print('有 %d 首歌還沒有逐字時間，但找不到對齊模型（路徑在 tools/設定.json），先略過，這些歌不會有移動圓點。' % len(todo))
        return
    print('有 %d 首歌要分析每個字的時間（每首約 2 秒）：' % len(todo), flush=True)
    r = subprocess.run([py, '-I', '-B', '-W', 'ignore', os.path.join(L.WEB, 'tools', 'chars.py'), home] + todo)
    if r.returncode:
        print('  逐字分析沒有完成，這些歌先沒有移動圓點。')


def need_check(songs, patches):
    """還沒有請第二個 AI 檢查過的歌。剛分析完的已經檢查過了，這裡是補以前的。"""
    cfg = json.load(open(CFG, encoding='utf-8')) if os.path.exists(CFG) else {}
    py, home = cfg.get('AI用的Python', ''), cfg.get('人聲與對齊模型', '')
    todo = [s['stem'] for s in songs if check.load(s, L.read_lyrics(s['lyrics'], patches.get(s['stem']))[0], L.tag(s)) is None]
    if not todo:
        return
    if not (os.path.exists(py) and check.ready(home)):
        print('有 %d 首歌還沒有用第二個 AI 檢查時間，但找不到檢查用的模型（路徑在 tools/設定.json），先略過。' % len(todo))
        return
    r = subprocess.run([py, '-I', '-B', '-W', 'ignore', os.path.join(L.WEB, 'tools', 'check.py'), home] + todo)
    if r.returncode:
        print('  檢查沒有完成，不影響字幕。')


def need_pitch(songs):
    """主唱的音高（音階圖和打分數用）：還沒算過、或音檔換過的歌才算。"""
    todo = [s['stem'] for s in songs if os.path.exists(L.part_path(s, '主唱')) and '主唱' not in L.parts_todo(s) and pitch.load(s, L.tag(s)) is None]
    if not todo:
        return
    cfg = json.load(open(CFG, encoding='utf-8')) if os.path.exists(CFG) else {}
    py = cfg.get('AI用的Python', '')
    if not os.path.exists(py):
        print('有 %d 首歌還沒有主唱的音高，但找不到 AI 工具（路徑在 tools/設定.json），先略過，這些歌沒有音階圖。' % len(todo))
        return
    print('有 %d 首歌要分析主唱的音高（每首約 7 秒）：' % len(todo), flush=True)
    r = subprocess.run([py, '-I', '-B', '-W', 'ignore', os.path.join(L.WEB, 'tools', 'pitch.py')] + todo)
    if r.returncode:
        print('  音高分析沒有完成，這些歌先沒有音階圖。')


def clock(t):
    return '%d:%04.1f' % (t // 60, t % 60)


def report(notes, total):
    """把檢查結果寫成一份看得懂的清單。notes：[(歌名, 第幾句, 開始時間, 歌詞, 結果, 差幾秒, 您調過嗎)]"""
    off, lost = ([x for x in notes if x[4] == k] for k in ('偏', '？'))
    row = lambda x: '%s　第 %d 句　%s　%s' % (x[0], x[1], clock(x[2]), x[3])
    with open(REPORT, 'w', encoding='utf-8', newline='\n') as f:
        f.write('字幕檢查結果（執行「更新歌曲.bat」時自動更新，請勿手動修改）\n\n'
                '第二個 AI（Qwen3）用不同的方法把每句再聽一次，和現在的字幕比。它只檢查，不會改時間。\n\n'
                '檢查了 %d 句：%d 句相符，%d 句可能偏了，%d 句它聽不清楚。\n' % (total, total - len(notes), len(off), len(lost)))
        f.write('\n\n一、可能偏了，請優先用網頁的「校正時間」聽一聽（%d 句）\n\n' % len(off))
        f.writelines(row(x) + '　它認為應該%s %.1f 秒%s\n' % ('晚' if x[5] > 0 else '早', abs(x[5]), '（您調過）' if x[6] else '') for x in off)
        f.write('\n\n二、它聽不清楚，無法判斷，不代表字幕有錯（%d 句）\n\n' % len(lost))
        f.writelines(row(x) + '\n' for x in lost)
    print('第二個 AI 檢查了 %d 句：%d 句相符，%d 句可能偏了，%d 句它聽不清楚。清單在 歌曲資料/字幕檢查結果.txt' % (total, total - len(notes), len(off), len(lost)))


def md5(path):
    with open(path, 'rb') as f:
        return hashlib.md5(f.read()).hexdigest()


def sound_md5(path):
    """只看聲音本身（不含歌名標籤與封面圖），改標籤不會被當成換了音檔。"""
    r = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-map', '0:a:0', '-c', 'copy', '-f', 'md5', '-'], capture_output=True)
    return r.stdout.decode().strip()


def prepare(s, old):
    """準備一首歌的封面與聲波。用內容比對音檔有沒有換過：換上的檔案日期可能更舊，看日期不可靠。
    回傳 (封面, 長度, 聲波, 字幕時間是不是舊音檔的, 新紀錄, 網頁播放的原曲)。"""
    now = {'音檔': md5(s['audio']), '字幕': md5(s['srt']), '聲音': old.get('聲音', '')}
    redo = old.get('音檔') != now['音檔']
    if redo:
        now['聲音'] = sound_md5(s['audio'])
    # 字幕檔更新過，就當作已經配合現在的音檔
    now['字幕配合的聲音'] = old['字幕配合的聲音'] if old.get('字幕') == now['字幕'] else now['聲音']
    now['有封面'], c = cover(s, redo, old.get('有封面'))
    dur, wv = wave(s, redo)
    now['長度標錯'], play = playable(s, redo, old.get('長度標錯'), dur)
    return c, dur, wv, now['字幕配合的聲音'] != now['聲音'], now, play


def playable(s, redo, wrong, dur):
    """有的 MP3 標的長度和實際不同，瀏覽器跳著播會偏掉（試過差到 0.4 秒）。聲音原封不動另存一份、補上正確長度，給網頁播放。"""
    if not s['audio'].lower().endswith('.mp3'):
        return False, s['audio']
    if redo or wrong is None:
        r = subprocess.run(['ffprobe', '-v', 'quiet', '-show_entries', 'format=duration', '-of', 'csv=p=0', s['audio']], capture_output=True)
        wrong = abs(float(r.stdout or dur) - dur) > 0.1
    out = os.path.join(L.WEB, '歌曲資料', '混音', s['stem'] + '_原曲.mp3')
    if wrong and (redo or not os.path.exists(out)):
        os.makedirs(os.path.dirname(out), exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', s['audio'], '-map', '0:a:0', '-c', 'copy', '-f', 'mp3', out + '.part'], check=True)
        L.rename(out + '.part', out)
    return wrong, out if wrong else s['audio']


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
    args, again = sys.argv[1:], []
    if '--重新定位' in args:
        k = args.index('--重新定位')
        args, again = args[:k], pick_songs(songs, args[k + 1:])
        if not again:
            sys.exit('請在 --重新定位 後面寫歌名。')
    if args:
        wrong = [a for a in args if a not in {s['artist'] for s in songs}]
        if wrong:                                          # 打錯時直接停下來，不然會把網頁資料清空
            sys.exit('找不到歌手：%s。沒有更動任何檔案。' % '、'.join(wrong))
        songs = [s for s in songs if s['artist'] in args]
        lonely = [x for x in lonely if any('：%s/' % a in x.replace(os.sep, '/') for a in args)]
    patches, out, warn = L.load_patches(), [], []
    need_ai(songs, again)
    need_split(songs)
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
    need_chars([s for s in ready if not made[s['stem']][3]], patches)      # 字幕還配合舊音檔的歌，先不分析
    need_check([s for s in ready if not made[s['stem']][3]], patches)
    need_pitch(ready)
    doubts, checked = [], 0
    for s in songs:
        lines, notes = L.read_lyrics(s['lyrics'], patches.get(s['stem']))
        warn += ['%s：%s' % (s['stem'], x) for x in notes]
        way = patches.get(s['stem'], {}).get('實際唱法')
        if way and len(L.read_lyrics(s['lyrics'])[0]) != way['原檔句數'] and not patches[s['stem']].get('只用前幾句'):
            warn.append('%s：歌詞檔的句數改過，歌詞補正.json 裡的「實際唱法」（原檔句數 %d）沒有套用，請重寫或刪掉' % (s['stem'], way['原檔句數']))
        if not os.path.exists(s['srt']):
            warn.append('%s：沒有字幕檔，先不放進網頁' % s['stem'])
            continue
        c, dur, wv, stale, _, play = made[s['stem']]
        if stale:
            warn.append('%s：音檔換過了，字幕時間還是配合舊音檔的。把字幕檔移走再執行一次，就會重新分析。' % s['stem'])
        times = L.read_srt(s['srt'])
        if len(times) != len(lines):
            warn.append('%s：字幕 %d 句、歌詞 %d 句，數量不同。刪掉字幕檔再執行一次就會重新分析。' % (s['stem'], len(times), len(lines)))
            continue
        ai_path = os.path.join(AI, s['stem'] + '.json')
        ai = json.load(open(ai_path, encoding='utf-8')) if os.path.exists(ai_path) else []
        ai = ai if len(ai) == len(lines) else []
        if sum(x[2] < 0.5 for x in ai) > len(lines) * 0.6:
            warn.append('%s：大部分的句子都對不上錄音，歌詞檔可能是別首歌' % s['stem'])
        tag = L.tag(s)
        rows, chars = [], L.read_chars(s, [[u[0] for u in L.units(l)] for l in lines], tag)
        looks = check.load(s, lines, tag)
        second = check.tell(looks, times, chars) if looks else [None] * len(lines)
        checked += sum(x is not None for x in second)
        for i, (l, (a, b)) in enumerate(zip(lines, times)):
            words = L.words(l)
            if l['r'] != l['k'] and L.pair(l['k'], l['r']) is None:       # 配不起來：整行顯示，不逐字
                warn.append('%s 第 %d 句：假名與拼音對不上' % (s['stem'], i + 1))
            fur = l['k'] and L.furigana(l['o'], l['k']) or [[l['o'], '']]
            row = {'s': a, 'e': b, 'o': fur, 'k': words, 'z': l['z']}
            if ai:
                row['a'] = ai[i]
            if chars[i]:
                row['c'], ca = chars[i]
                if ca != row['c']:                         # 這句有手動改過的字：網頁上可以還原成 AI 的時間
                    row['ca'] = ca
            if second[i] and second[i][0] != '同':
                mine = bool(ai) and max(abs(ai[i][0] - a), abs(ai[i][1] - b)) > 0.02 or 'ca' in row
                doubts.append((s['stem'], i + 1, a, l['o'], *second[i], mine))
                if second[i][0] == '偏':
                    row['q'] = second[i][1]                # 第二個 AI 認為差幾秒，網頁上會標出來
            rows.append(row)
        left = L.parts_todo(s)                             # 音檔換過、還沒重新分離的，不能拿舊的來播
        part = {k: '' if n in left else url(L.part_path(s, n)) for k, n in (('voice', '人聲'), ('music', '伴奏'), ('lead', '主唱'), ('back', '和聲伴奏'), ('half', '主唱50%'), ('quarter', '主唱25%'))}
        out.append({'id': s['stem'], 'title': s['title'], 'artist': s['artist'], **({'lang': 'zh'} if s['lang'] == 'zh' else {}), 'audio': url(play), **part,
                    'cover': url(c) if c else '', 'srt': os.path.basename(s['srt']), 'chars': os.path.basename(s['chars']), 'tag': tag, 'dur': dur, 'rate': WAVE_RATE, 'wave': wv, 'pitch': pitch.load(s, tag) or '', 'lines': rows})
    with open(os.path.join(DATA, 'songs.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('// 這個檔案由「更新歌曲.bat」自動產生，請勿手動修改\nwindow.CHARS_NOTE=%s;\nwindow.SONGS=[\n' % json.dumps(L.CHARS_NOTE, ensure_ascii=False))
        f.write(',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in out))
        f.write('\n];\n')
    print('完成：網頁裡有 %d 首歌、%d 句歌詞。' % (len(out), sum(len(x['lines']) for x in out)))
    if checked and not args:                               # 只處理部分歌手時，不要蓋掉整份清單
        report(doubts, checked)
    for x in warn:
        print('  注意 ', x)
    for x in lonely:
        print('  略過 ', x)


main()
