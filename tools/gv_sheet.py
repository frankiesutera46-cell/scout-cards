import sys,subprocess,json
from PIL import Image
v=sys.argv[1];n=int(sys.argv[2]) if len(sys.argv)>2 else 8
d=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',v],capture_output=True,text=True).stdout)
ims=[]
for i in range(n):
    t=2.4+(d-5)*(i+0.5)/n
    subprocess.run(['ffmpeg','-v','error','-y','-ss',str(t),'-i',v,'-frames:v','1','-vf','scale=640:-1','/tmp/_s.jpg']);ims.append(Image.open('/tmp/_s.jpg').copy())
w,h=ims[0].size;sh=Image.new('RGB',(w*2,h*((n+1)//2)),'white')
for i,im in enumerate(ims):sh.paste(im,((i%2)*w,(i//2)*h))
sh.save(sys.argv[3] if len(sys.argv)>3 else '/tmp/gvsheet.jpg',quality=78)
