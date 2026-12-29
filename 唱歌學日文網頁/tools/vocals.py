"""人聲分離：先把歌曲拆成「人聲」和「伴奏」，再把人聲拆成「主唱」和「和聲」。

用法：python vocals.py <模型資料夾> [歌曲名稱 …]      （不寫名稱就是全部，已經分離過的會略過）
每首歌產生這些檔，音檔換過會自動重做：
  歌手資料夾/<歌曲名稱>_主唱.mp3        只有主唱
  歌手資料夾/<歌曲名稱>_人聲.mp3        主唱＋和聲
  歌手資料夾/<歌曲名稱>_和聲伴奏.mp3    和聲＋音樂（原曲減掉主唱）
  歌手資料夾/<歌曲名稱>_伴奏.mp3        只有音樂（原曲減掉人聲）
  歌曲資料/混音/<歌曲名稱>_主唱50.mp3、_主唱25.mp3    原曲，但主唱只剩 50%、25% 的音量
  <模型資料夾>/vocals/<歌曲名稱>.<代碼>.flac          人聲，16 kHz 單聲道，給字幕對時間用
模型：BS-Roformer-Resurrection（huggingface.co/pcunwa/BS-Roformer-Resurrection）　取出人聲
      bs-roformer-karaoke（huggingface.co/becruily/bs-roformer-karaoke）　　　　　從人聲裡取出主唱
"""
import os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, torch, yaml
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lyrics as L

SR = 44100
RATE = '192k'                         # 產生的 mp3 的音質
SPLIT = ('separation', 'BS-Roformer-Resurrection-Config.yaml', 'BS-Roformer-Resurrection.ckpt')
KARAOKE = ('karaoke', 'config.yaml', 'bs_roformer_karaoke_frazer_becruily.ckpt')
tag = L.tag


class Yaml(yaml.SafeLoader):
    pass


Yaml.add_constructor('tag:yaml.org,2002:python/tuple', lambda l, n: tuple(l.construct_sequence(n)))


def has(home, model):
    return all(os.path.exists(os.path.join(home, model[0], n)) for n in model[1:])


def load(home, model=SPLIT):
    sys.path.insert(0, os.path.join(home, 'code'))
    from models.bs_roformer.bs_roformer import BSRoformer
    d = os.path.join(home, model[0])
    with open(os.path.join(d, model[1]), encoding='utf-8') as f:
        cfg = yaml.load(f, Yaml)
    m = BSRoformer(**cfg['model'])
    w = torch.load(os.path.join(d, model[2]), map_location='cpu', weights_only=True)
    m.load_state_dict(w.get('state_dict', w))
    return m.eval().to('cuda' if torch.cuda.is_available() else 'cpu'), cfg['audio']['chunk_size']


def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-vn', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    return torch.from_numpy(np.frombuffer(raw, np.float32).reshape(-1, 2).T.copy())


@torch.no_grad()
def split(model, size, x, batch=4):
    """一段一段分離，前後重疊一半再疊起來，接縫處才不會有斷點。"""
    dev, n = next(model.parameters()).device, x.shape[1]
    hop = size // 2
    x = torch.nn.functional.pad(x, (hop, size + hop))
    win = torch.hann_window(size)
    out, tot = torch.zeros_like(x), torch.zeros(x.shape[1])
    at = list(range(0, n + hop, hop))
    for q in range(0, len(at), batch):
        part = torch.stack([x[:, a:a + size] for a in at[q:q + batch]]).to(dev)
        with torch.autocast(dev.type, enabled=dev.type == 'cuda'):
            y = model(part)
        for a, v in zip(at[q:q + batch], y.float().cpu()):
            out[:, a:a + size] += v.reshape(2, -1) * win
            tot[a:a + size] += win
    return (out / tot.clamp(min=1e-4))[:, hop:hop + n]


def vocal_path(home, s):
    """人聲檔的位置；檔名帶音檔內容的代碼，換過音檔就會重新分離。"""
    return os.path.join(home, 'vocals', '%s.%s.flac' % (s['stem'], tag(s)))


def write(x, out, args):
    """x 是 [聲道, 取樣點]。先寫到 .part 再改名，中途停掉也不會留下壞檔。"""
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(x.shape[0]), '-i', '-'] + args + [out + '.part'],
                   input=x.numpy().T.astype(np.float32).tobytes(), check=True)
    os.replace(out + '.part', out)


def write_part(x, s, kind, t):
    os.makedirs(os.path.dirname(L.part_path(s, kind)), exist_ok=True)
    write(x, L.part_path(s, kind), ['-c:a', 'libmp3lame', '-b:a', RATE, '-id3v2_version', '3', '-metadata', 'comment=' + L.part_mark(t),
                                    '-metadata', 'title=%s（%s）' % (s['title'], kind), '-metadata', 'artist=' + s['artist'], '-f', 'mp3'])


def make(home, songs):
    karaoke = has(home, KARAOKE)
    todo = []
    for s in songs:
        parts = [k for k in L.parts_todo(s) if karaoke or k not in L.LEAD]
        flac = not os.path.exists(vocal_path(home, s))
        if parts or flac:
            todo.append((s, parts, flac))
    if not todo:
        return
    os.makedirs(os.path.join(home, 'vocals'), exist_ok=True)
    model, size = load(home)
    lead_model = load(home, KARAOKE) if any(k in L.LEAD for _, parts, _ in todo for k in parts) else None
    with ThreadPoolExecutor(4) as pool:
        for n, (s, parts, flac) in enumerate(todo, 1):
            x = decode(s['audio'])
            y = split(model, size, x)                      # 人聲
            z = split(*lead_model, y) if any(k in L.LEAD for k in parts) else 0      # 主唱：從人聲裡取，比直接從原曲取準
            sound = {'人聲': lambda: y, '伴奏': lambda: x - y, '主唱': lambda: z, '和聲伴奏': lambda: x - z,
                     '主唱50%': lambda: x - z * 0.5, '主唱25%': lambda: x - z * 0.75}
            t, jobs = tag(s), []
            if flac:
                jobs.append(pool.submit(write, y.mean(0, keepdim=True), vocal_path(home, s), ['-ar', '16000', '-f', 'flac']))
            for kind in parts:                              # 都是用原曲去減，加回去就是原曲，不會少掉聲音
                jobs.append(pool.submit(write_part, sound[kind](), s, kind, t))
            for q in jobs:
                q.result()
            print('  人聲分離完成 (%d/%d) %s' % (n, len(todo), s['stem']), flush=True)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    songs = L.find_songs()[0]
    make(sys.argv[1], [s for s in songs if not sys.argv[2:] or s['stem'] in sys.argv[2:]])
