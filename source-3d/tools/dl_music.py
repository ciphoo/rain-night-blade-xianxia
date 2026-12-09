#!/usr/bin/env python3
import json,sys,subprocess,os,re
tag=sys.argv[1]
os.chdir('/workspace/output/rainblade3d/assets-src')
d=json.load(open(f'res-{tag}.json'))
for it in d.get('success_items',[]):
    nid=it['node_id']; fn=it.get('file_name') or (nid+'.mp3')
    base=re.sub(r'\s*\(\d+\)','',fn)
    r=subprocess.run(['mcode-tools','get_asset_url',nid],capture_output=True,text=True)
    try:
        u=json.loads(r.stdout)['download_url']
    except Exception as e:
        print('URLFAIL',nid,r.stdout[:200],r.stderr[:200]); continue
    out='dl_'+base
    subprocess.run(['curl','-sL','-m','300','-o',out,u])
    print('OK',nid,out,os.path.getsize(out))
for it in d.get('failed_items',[]):
    print('FAIL',it)
