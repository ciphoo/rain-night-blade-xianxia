#!/usr/bin/env python3
import json,sys,subprocess,os
os.chdir('/workspace/output/rainblade3d/assets-src')
files=sys.argv[2:]
out=[]
for f in files:
    r=subprocess.run(['mcode-tools','upload_temp_url',f],capture_output=True,text=True)
    try:
        j=json.loads(r.stdout); u=j.get('temp_url') or j.get('url')
    except Exception as e:
        print('UPFAIL',f,r.stdout[:300],r.stderr[:300]); continue
    out.append({'url':u,'mime_type':'audio/mpeg','prompt':'这是一段游戏配乐。请描述：1) 主要乐器；2) 情绪与节奏（快/慢、激烈/平静）；3) 是否有人声演唱或说话（请明确回答有/没有）；4) 是否适合作为武侠动作游戏的战斗配乐。'})
json.dump({'audio_info':out},open(sys.argv[1],'w'),ensure_ascii=False)
print('wrote',sys.argv[1],len(out))
