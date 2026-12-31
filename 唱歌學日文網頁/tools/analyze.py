"""用 AI 替歌曲定時間、產生字幕檔（需要顯示卡版 PyTorch 與模型，路徑在 tools/設定.json）。

用法：python analyze.py <Whisper模型檔> [--重新定位] [--輸出 <資料夾>] <歌名> [<歌名> …]
平常由 build_songs.py 自動呼叫，只處理還沒有字幕檔的歌。
--重新定位：已有字幕檔的歌也重算；使用者自己在網頁上調過的時間會保留。
--輸出：結果寫到別的資料夾，先比較、不動到現在的字幕。
每次算完，都會再請第二個 AI 檢查一次（check.py）。
方法見「製作字幕方法.md」。
"""
import json, os, sys, time
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
import whisper
import align, check, lyrics as L

NEED = ('separation/BS-Roformer-Resurrection.ckpt', 'separation/BS-Roformer-Resurrection-Config.yaml',
        'mms_fa/model.pt', 'code/models/bs_roformer/bs_roformer.py', 'code/models/bs_roformer/attend.py')


def new_way(F, timer, home, s, lines):
    """人聲分離 → 逐字母發音對齊 → 找開口瞬間。回傳每句 [開始, 結束, 把握度]。"""
    import timing, vocals
    path = vocals.vocal_path(home, s)
    raw, score, _ = timer.times(path, lines, tips := timing.load_tips(s['stem'], vocals.tag(s)))
    times = timing.arrange(raw)
    weak = [i for i, (q, first) in enumerate(score) if (q < 0.5 or first < 0.3) and len(tips.get(i, ())) < 3]
    # 發音對得不夠清楚的句子，不給歌詞重新聽寫一次，聽到的是不是這一句
    spans = [times[i] for i in weak]
    a, b = (align.hear(F, whisper.load_audio(x), spans, s['lang']) if weak else [] for x in (path, s['audio']))
    sure = {i: max(align.alike(lines[i], x), align.alike(lines[i], y)) for i, x, y in zip(weak, a, b)}
    return [[p, q, 1.0 if i not in sure and i not in tips else 0.8 if sure.get(i, 1) >= 0.6 or score[i][0] >= 0.5 else 0.5 if sure[i] >= 0.4 else 0.3]
            for i, (p, q) in enumerate(times)]


def old_way(F, model, s, lines):
    """沒有人聲分離與對齊模型時用的方法：只靠 Whisper。只會日文。"""
    audio = whisper.load_audio(s['audio'])
    r = align.analyse(model, audio, lines)
    return align.polish(F, audio, align.voice(s['audio']), lines, r['times'])[0]


def fixed_by_user(srt, ai):
    """字幕檔和 AI 時間不同的地方，就是使用者自己調過的，要保留。"""
    if not (os.path.exists(srt) and os.path.exists(ai)):
        return {}
    with open(ai, encoding='utf-8') as f:
        old = json.load(f)
    now = L.read_srt(srt)
    if len(old) != len(now):
        return {}
    return {(i, k): now[i][k] for i in range(len(now)) for k in (0, 1) if abs(now[i][k] - old[i][k]) > 0.015}


def main():
    args = sys.argv[1:]
    model_path, again, out = args.pop(0), '--重新定位' in args, None
    if '--輸出' in args:
        k = args.index('--輸出')
        out = args[k + 1]
        del args[k:k + 2]
        os.makedirs(out, exist_ok=True)
    songs = [s for s in L.find_songs()[0] if s['stem'] in args]
    with open(os.path.join(L.WEB, 'tools', '設定.json'), encoding='utf-8') as f:
        home = json.load(f).get('人聲與對齊模型', '')
    better = all(os.path.exists(os.path.join(home, x)) for x in NEED) if home else False
    print('載入 AI 模型…' if better else '載入 AI 模型…（找不到人聲分離與對齊模型，改用舊方法，時間會比較不準）', flush=True)
    timer = None
    if better:
        import timing, vocals
        vocals.make(home, songs)
        timer = timing.Timer(home)
    model = align.load_model(model_path)
    F = align.Forced(model)
    patches = L.load_patches()
    ai_dir = os.path.join(L.WEB, '歌曲資料', 'AI時間')
    os.makedirs(ai_dir, exist_ok=True)
    done = []                                              # 等一下要檢查的歌
    for n, s in enumerate(songs, 1):
        t = time.time()
        lines, _ = L.read_lyrics(s['lyrics'], patches.get(s['stem']))
        times = new_way(F, timer, home, s, lines) if better else old_way(F, model, s, lines)
        ai = os.path.join(ai_dir, s['stem'] + '.json')
        mine = fixed_by_user(s['srt'], ai) if again else {}
        srt = s['srt']
        if out:
            ai, srt = (os.path.join(out, os.path.basename(x)) for x in (ai, srt))
        if again or out or not os.path.exists(srt):
            import timing
            show = timing.arrange(times, mine) if mine else times
            before = L.read_srt(s['srt']) if os.path.exists(s['srt']) else None
            L.write_srt(srt, lines, [x[:2] for x in show])
            if better:                                     # 開始時間重算過，每個字距離開始幾秒也要跟著重算
                import chars
                chars.make(timer, home, s, lines, L.read_srt(srt), True, os.path.join(out, s['stem'] + '_逐字.json') if out else None, before)
        with open(ai, 'w', encoding='utf-8') as f:
            json.dump(times, f)
        done.append(dict(s, srt=srt, chars=os.path.join(out, s['stem'] + '_逐字.json') if out else s['chars']))
        print('(%d/%d) %s　%d 句，%d 句沒把握%s，%.0f 秒' % (n, len(songs), s['stem'], len(lines), sum(x[2] < 0.5 for x in times),
              '，保留您調過的 %d 個時間' % len(mine) if mine else '', time.time() - t), flush=True)
    if better:
        try:
            check.make(home, done, patches, out)
        except Exception as e:                             # 檢查失敗不影響已經做好的字幕
            print('  第二個 AI 的檢查沒有完成，字幕已經做好，不受影響：%s' % e, flush=True)


if __name__ == '__main__':
    main()
