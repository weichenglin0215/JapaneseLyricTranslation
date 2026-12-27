"""替還沒有字幕檔的歌產生字幕檔（需要顯示卡版 PyTorch 與 Whisper 模型）。

用法：python analyze.py <模型檔> <歌名> [<歌名> …]
由 build_songs.py 自動呼叫，平常不需要自己執行。
"""
import json, os, sys, time
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
import whisper
import align, lyrics as L

model_path, want = sys.argv[1], set(sys.argv[2:])
songs = [s for s in L.find_songs()[0] if s['stem'] in want]
print('載入 AI 模型…', flush=True)
model = align.load_model(model_path)
patches = L.load_patches()
ai_dir = os.path.join(L.WEB, '歌曲資料', 'AI時間')
os.makedirs(ai_dir, exist_ok=True)
for n, s in enumerate(songs, 1):
    t = time.time()
    lines, _ = L.read_lyrics(s['lyrics'], patches.get(s['stem']))
    audio = whisper.load_audio(s['audio'])
    r = align.analyse(model, audio, lines)
    r['times'], _ = align.polish(align.Forced(model), audio, align.voice(s['audio']), lines, r['times'])
    with open(os.path.join(ai_dir, s['stem'] + '.json'), 'w', encoding='utf-8') as f:
        json.dump(r['times'], f)
    if not os.path.exists(s['srt']):
        L.write_srt(s['srt'], lines, [(a, b) for a, b, _ in r['times']])
    weak = sum(c < 0.5 for _, _, c in r['times'])
    print('(%d/%d) %s　%d 句，%d 句沒把握，%.0f 秒' % (n, len(songs), s['stem'], len(lines), weak, time.time() - t), flush=True)
