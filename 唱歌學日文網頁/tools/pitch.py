"""主唱的音高：給網頁的音階圖和打分數用。

用法：python pitch.py [歌曲名稱 …]      （不寫名稱就是全部，已經算過的會略過）
讀 <歌曲名稱>_主唱.mp3，每 0.02 秒算一次音高，存成 歌曲資料/音高/<歌曲名稱>.txt：
  第 1 行是音檔的代碼（換過音檔就會重算），第 2 行是音高，一格一個位元組（base64）：
    0＝沒有唱，1＝有唱但聽不清楚音高，2 以上＝音高（MIDI 音高 = 33 + (數字 − 2) ÷ 4）
用兩個模型（FCPE、CREPE）各算一次，兩個都一樣才算數；不一樣的記成「聽不清楚」，網頁不拿來計分。
"""
import base64, os, subprocess, sys, warnings
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lyrics as L

SR, HOP = 16000, 160                  # 每 0.01 秒算一次，再兩格併成一格
LOW, HIGH, BASE = 65, 1100, 33        # 音高範圍（Hz）；BASE 是最低的 MIDI 音高


def decode(path):
    import numpy as np
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-vn', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def curve(x, fcpe, dev):
    """回傳每 0.02 秒一格的數字，意思見最上面的說明。"""
    import numpy as np, torch, torchcrepe
    n = len(x) // HOP
    with torch.no_grad():
        a = fcpe.infer(torch.from_numpy(x)[None, :, None].to(dev), sr=SR, decoder_mode='local_argmax', threshold=0.006, f0_min=LOW, f0_max=HIGH,
                       interp_uv=False, output_interp_target_length=n).squeeze().cpu().numpy()
        b, sure = torchcrepe.predict(torch.from_numpy(x)[None], SR, HOP, LOW, HIGH, 'full', batch_size=2048, device=dev, return_periodicity=True,
                                     decoder=torchcrepe.decode.weighted_argmax)
    b, sure = b[0].cpu().numpy()[:n], sure[0].cpu().numpy()[:n]
    pad = np.concatenate([np.zeros(256, np.float32), x, np.zeros(512, np.float32)]) ** 2
    tot = np.concatenate([[0], np.cumsum(pad, dtype=np.float64)])
    at = np.arange(n) * HOP
    db = 10 * np.log10((tot[at + 512] - tot[at]) / 512 + 1e-12)
    sung = a > 0
    if not sung.any():
        return bytes((n + 1) // 2)
    sung &= db > max(-55, np.percentile(db[sung], 90) - 28)                # 太小聲的是殘響或沒分乾淨的聲音
    midi = lambda f: 69 + 12 * np.log2(np.maximum(f, 1) / 440)
    ma, mb = midi(a), midi(b)
    good = sung & (sure > 0.4) & (abs(ma - mb) < 0.6)
    out = bytearray()
    for i in range(0, n, 2):
        g = [ma[k] for k in range(i, min(i + 2, n)) if good[k]]
        v = sum(sung[i:i + 2])
        out.append(int(np.clip(round((np.mean(g) - BASE) * 4) + 2, 2, 255)) if g else 1 if v else 0)
    return bytes(out)


def path(s):
    return os.path.join(L.WEB, '歌曲資料', '音高', s['stem'] + '.txt')


def load(s, tag):
    """讀算好的音高（base64）；還沒算過、或音檔換過，就是 None。"""
    if not os.path.exists(path(s)):
        return None
    with open(path(s), encoding='utf-8') as f:
        t, v = f.read().split('\n')[:2]
    return v if t == tag else None


def make(songs):
    todo = [s for s in songs if os.path.exists(L.part_path(s, '主唱')) and '主唱' not in L.parts_todo(s) and load(s, L.tag(s)) is None]
    if not todo:
        return
    import contextlib, io, torch
    from torchfcpe import spawn_bundled_infer_model
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    quiet = lambda: contextlib.redirect_stdout(io.StringIO())              # 這個模型會印很多訊息
    with quiet():
        fcpe = spawn_bundled_infer_model(device=dev)
    os.makedirs(os.path.dirname(path(todo[0])), exist_ok=True)
    for n, s in enumerate(todo, 1):
        x = decode(L.part_path(s, '主唱'))
        with quiet():
            v = curve(x, fcpe, dev)
        with open(path(s) + '.part', 'w', encoding='utf-8', newline='\n') as f:
            f.write('%s\n%s\n' % (L.tag(s), base64.b64encode(v).decode()))
        L.rename(path(s) + '.part', path(s))
        print('  音高分析完成 (%d/%d) %s' % (n, len(todo), s['stem']), flush=True)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    warnings.filterwarnings('ignore')
    make([s for s in L.find_songs()[0] if not sys.argv[1:] or s['stem'] in sys.argv[1:]])
