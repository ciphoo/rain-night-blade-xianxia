#!/bin/bash
# usage: gen_music.sh <req.json> <tag>
cd /workspace/output/rainblade3d/assets-src || exit 1
REQ=$1; TAG=$2
mcode-tools connector call connector__matrix__batch_text_to_music --args-file "$REQ" > "res-$TAG.json" 2> "err-$TAG.txt"
echo "call exit $?"
python3 - "$TAG" <<'PY'
import json,sys,subprocess,os
tag=sys.argv[1]
d=json.load(open(f'res-{tag}.json'))
for it in d.get('success_items',[]):
    nid=it['node_id']; fn=it.get('file_name') or (nid+'.mp3')
    r=subprocess.run(['mcode-tools','get_asset_url',nid],capture_output=True,text=True)
    try:
        u=json.loads(r.stdout)['download_url']
    except Exception as e:
        print('URLFAIL',nid,r.stdout[:200],r.stderr[:200]); continue
    out=f'dl_{tag}_{fn}'
    subprocess.run(['curl','-sL','-m','300','-o',out,u])
    print('OK',nid,out,os.path.getsize(out))
for it in d.get('failed_items',[]):
    print('FAIL',it)
PY
echo done-$TAG