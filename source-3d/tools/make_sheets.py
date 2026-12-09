from PIL import Image
import os, shutil
S='/workspace/output/rainblade3d/shots'; P='/workspace/output/rainblade3d/preview'
os.makedirs(P, exist_ok=True)
L=['f-title','f-intro','f-poem','f-fight','f-atk','f-kill','f-ult','f-bossin','f-boss']
def tile(n, w, h):
    im=Image.open(S+'/'+n+'.jpg').convert('RGB'); im.thumbnail((w,h)); return im
sh=Image.new('RGB',(640*3,360*3),(5,7,13))
for i,n in enumerate(L): sh.paste(tile(n,640,360),((i%3)*640,(i//3)*360))
sh.save(S+'/sheet1.jpg',quality=88)
L2=['f-dead','f-act1','f-act2','f-act3','f-end','f-over']
sh2=Image.new('RGB',(640*3,360*2+480),(5,7,13))
for i,n in enumerate(L2): sh2.paste(tile(n,640,360),((i%3)*640,(i//3)*360))
for i,n in enumerate(['f-portrait','f-p-end','f-p-over']): sh2.paste(tile(n,270,480),(i*640+185,720))
sh2.save(S+'/sheet2.jpg',quality=88)
for n in L+L2+['f-portrait','f-p-end','f-p-over']: shutil.copy(S+'/'+n+'.jpg', P+'/'+n+'.jpg')
shutil.copy(S+'/sheet1.jpg', P+'/sheet1.jpg'); shutil.copy(S+'/sheet2.jpg', P+'/sheet2.jpg')
print(sorted(os.listdir(P)))
