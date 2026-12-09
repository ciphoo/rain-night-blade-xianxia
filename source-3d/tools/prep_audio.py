#!/usr/bin/env python3
# 音频预处理：裁掉首尾静音 → 响度归一 → 降码率，写进 assets/
import json, subprocess, sys, os, re
ROOT = '/workspace/output/rainblade3d'
SRC = ROOT + '/assets-src'
OUT = ROOT + '/assets'
# 名称: (源文件, 起始秒, 时长秒)   None 表示不裁
MUSIC = {
  'm_title': ('dl_m_title.mp3', None, None),
  'm_act0': ('dl_d_d_act0.mp3', None, None),
  'm_act1': ('dl_d_d_act1.mp3', None, None),
  'm_act2': ('dl_a_m_battle1.mp3', None, None),
  'm_act3': ('dl_d_d_act3.mp3', 34.0, None),
  'm_bossin': ('dl_d_d_act3.mp3', None, 38.0),
  'm_boss': ('dl_d_d_boss.mp3', None, None),
  'm_calm': ('dl_m_calm.mp3', None, None),
  'm_dead': ('dl_m_interlude.mp3', None, None),
  'm_ending': ('dl_m_ending.mp3', None, None),
}
VO = ['vo_open', 'vo_p1', 'vo_p2', 'vo_p3', 'vo_p4', 'vo_p5', 'vo_p6', 'vo_boss1', 'vo_boss2', 'vo_boss3', 'bark1', 'bark2', 'bark3', 'bark4', 'bark5', 'bark6']
TRIM = 'silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.05,areverse'
def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print('FAIL', cmd[:120], r.stderr[-400:]); sys.exit(1)
    return r.stderr
def norm(src, dst, target, br, ch, ss=None, dur=None):
    pre = (['-ss', str(ss)] if ss is not None else []) + (['-t', str(dur)] if dur is not None else [])
    err = run(['ffmpeg', '-hide_banner'] + pre + ['-i', src, '-af', TRIM + ',loudnorm=I=%s:TP=-1.5:LRA=11:print_format=json' % target, '-f', 'null', '-'])
    m = re.search(r'\{[^{}]*"input_i"[^{}]*\}', err, re.S)
    j = json.loads(m.group(0))
    if j['input_i'] in ('-inf', '-nan', 'inf') or float(j['input_lra']) < 0.5:
        af = TRIM + ',volume=%.2fdB' % (-2.0 - float(j['input_tp']))
    else:
        af = (TRIM + ',loudnorm=I=%s:TP=-1.5:LRA=11:measured_I=%s:measured_TP=%s:measured_LRA=%s:measured_thresh=%s:offset=%s:linear=true' % (target, j['input_i'], j['input_tp'], j['input_lra'], j['input_thresh'], j['target_offset']))
    run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y'] + pre + ['-i', src, '-af', af, '-ar', '32000', '-ac', str(ch), '-b:a', br, '-map_metadata', '-1', dst])
    d = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dst], capture_output=True, text=True).stdout.strip()
    print('%-10s %6.1fs %7d KB  <- %s' % (os.path.basename(dst), float(d), os.path.getsize(dst) // 1024, os.path.basename(src)))
if __name__ == '__main__':
    only = sys.argv[1:]
    os.makedirs(OUT, exist_ok=True)
    for k, (f, ss, dur) in MUSIC.items():
        if only and k not in only: continue
        norm(os.path.join(SRC, f), os.path.join(OUT, k + '.mp3'), '-17', '80k', 2, ss, dur)
    for k in VO:
        if only and k not in only: continue
        norm(os.path.join(SRC, 'dl_' + k + '.mp3'), os.path.join(OUT, k + '.mp3'), '-16', '64k', 1)