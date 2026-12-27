"""檢查所有歌詞檔：假名與拼音能否逐字配對、漢字能否標出假名。"""
import sys
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
sys.dont_write_bytecode = True
sys.stdout.reconfigure(encoding='utf-8')
import lyrics as L
songs, lonely = L.find_songs()
patches = {} if '--raw' in sys.argv else L.load_patches()
n = bad = 0
for s in songs:
    lines, notes = L.read_lyrics(s['lyrics'], patches.get(s['stem']))
    for i, l in enumerate(lines, 1):
        n += 1
        if l['k'] and l['r'] != l['k'] and L.pair(l['k'], l['r']) is None:
            notes.append('第 %d 句 假名與拼音對不上：%s | %s' % (i, l['k'], l['r']))
        if l['k'] and l['k'] != l['o'] and L.furigana(l['o'], l['k']) is None:
            notes.append('第 %d 句 原文與假名不一致：%s | %s' % (i, l['o'], l['k']))
    if notes:
        print('■', s['stem'], '(%d 句)' % len(lines))
        for x in notes:
            print('   ', x); bad += 1
print('共 %d 首、%d 句，問題 %d 個' % (len(songs), n, bad))
for x in lonely:
    print(x)
