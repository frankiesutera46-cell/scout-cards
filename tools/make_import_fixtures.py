"""Made-up playbook pages for test_pbimport.py and the guide and home page pictures. No real team's plays.
make(folder) writes: field.pdf (2 plays drawn to scale on a field, the way Hudl prints them), slide.pdf (one defensive slide,
offense at the top, notes under it), photo.png (field.pdf page 1 as a picture) and notes.pdf (a page with no play)."""
import os,math,subprocess
from reportlab.pdfgen import canvas
B=(0,0,0);GR=(2/3,)*3
def field(path,plays):
    c=canvas.Canvas(path,pagesize=(612,792));Y=lambda y:792-y
    for name,men,lines,defs in plays:
        c.setStrokeColorRGB(*GR);c.setLineWidth(1.1)
        for y in(85.9,137.2,188.6,291.2,342.5): c.line(32.3,Y(y),579.4,Y(y))
        c.setStrokeColorRGB(.09,.098,.098);c.setLineWidth(.5);c.rect(32,Y(343.3),548,288.7)
        c.setStrokeColorRGB(.4,.4,1);c.setLineWidth(1.6);c.line(32.3,Y(239.9),579.4,Y(239.9))
        c.setFillColorRGB(0,0,0);c.setFont('Helvetica-Bold',17);c.drawRightString(580,Y(47),name)
        for pts,col,dash,end in lines:
            c.setStrokeColorRGB(*col);c.setFillColorRGB(*col);c.setLineWidth(1.6);c.setDash([5,5] if dash=='dash' else [])
            p=c.beginPath();p.moveTo(pts[0][0],Y(pts[0][1]))
            if dash=='zig':
                (x0,y0),(x1,y1)=pts[0],pts[1];n=int(math.hypot(x1-x0,y1-y0)/5);ux,uy=(x1-x0)/n,(y1-y0)/n;l=math.hypot(ux,uy)
                for i in range(1,n): s=3 if i%2 else -3;p.lineTo(x0+ux*i-uy/l*s,Y(y0+uy*i+ux/l*s))
                p.lineTo(x1,Y(y1))
                c.drawPath(p);p=c.beginPath();p.moveTo(x1,Y(y1));rest=pts[2:]
            else: rest=pts[1:]
            for q in rest:
                if len(q)==6: p.curveTo(q[0],Y(q[1]),q[2],Y(q[3]),q[4],Y(q[5]))
                else: p.lineTo(q[0],Y(q[1]))
            c.drawPath(p);c.setDash([]);e=pts[-1][-2:];a=(pts[-1][-4:-2] if len(pts[-1])==6 else pts[-2][-2:]);d=math.atan2(e[1]-a[1],e[0]-a[0])
            if end=='arrow':
                p=c.beginPath();p.moveTo(e[0],Y(e[1]))
                for s in(2.68,-2.68): p.lineTo(e[0]+math.cos(d+s)*5.8,Y(e[1]+math.sin(d+s)*5.8))
                p.close();c.drawPath(p,fill=1,stroke=1)
            if end=='block':
                p=c.beginPath();k=(math.cos(d+math.pi/2)*4.1,math.sin(d+math.pi/2)*4.1);p.moveTo(e[0]-k[0],Y(e[1]-k[1]));p.lineTo(e[0],Y(e[1]));p.lineTo(e[0]+k[0],Y(e[1]+k[1]));c.drawPath(p)
        for x,y,t,col in men:
            c.setFillColorRGB(*(col or (.933,)*3));c.setStrokeColorRGB(.18,.18,.18);c.setLineWidth(1.1)
            if t=='C': c.rect(x-6.15,Y(y)-6.15,12.3,12.3,fill=1);continue
            c.circle(x,Y(y),6.15,fill=1);c.setFillColorRGB(*((1,1,1) if col else (.29,)*3));c.setFont('Helvetica-Bold',9.8);c.drawCentredString(x,Y(y)-3.5,t)
        for x,y,t in defs: c.setFillColorRGB(.29,.29,.29);c.setFont('Helvetica-Bold',9.8);c.drawCentredString(x,Y(y)-3.5,t)
        c.showPage()
    c.save()
def kick(path):
    """A 70-yard kickoff page the way Hudl prints it, then its page of assignments."""
    c=canvas.Canvas(path,pagesize=(612,792));Y=lambda y:792-y;L,R,yd=47.5,563.7,9.684;los=636.1
    c.setStrokeColorRGB(*GR);c.setLineWidth(1.1);c.saveState();q=c.beginPath();q.rect(L-1,Y(734),R-L+2,679);c.clipPath(q,stroke=0);c.rect(L,Y(1120.3),R-L,120*yd);c.restoreState()
    for k in range(14): c.line(L,Y(103.6+k*5*yd),R,Y(103.6+k*5*yd))
    c.setFillColorRGB(.09,.098,.098)
    for y in(55,733.5): c.rect(L,Y(y+.5),R-L,.5,stroke=0,fill=1)
    c.setStrokeColorRGB(.4,.4,1);c.setLineWidth(1.6);c.line(L,Y(los),R,Y(los))
    c.setFillColorRGB(0,0,0);c.setFont('Helvetica-Bold',17);c.drawRightString(580,Y(47),'KICKOFF DEEP RIGHT')
    c.setLineWidth(1.6)
    for i in range(10):
        x=80+i*50;c.setStrokeColorRGB(0,0,1);c.line(x,Y(los+3),x,Y(80 if i!=4 else 300));c.setFillColorRGB(.8,.1,.1);c.setStrokeColorRGB(.18,.18,.18);c.circle(x,Y(los+9),5.8,fill=1);c.setFillColorRGB(1,1,1);c.setFont('Helvetica-Bold',8);c.drawCentredString(x,Y(los+9)-3,str(i+1))
    for x,y in((306,los+19),(200,95),(410,95)):
        c.setFillColorRGB(.97,.43,.03);p=c.beginPath();p.moveTo(x-5.8,Y(y-5.8));p.lineTo(x+5.8,Y(y-5.8));p.lineTo(x,Y(y+5.8));p.close();c.drawPath(p,fill=1,stroke=0)
    c.setFillColorRGB(.29,.29,.29);c.setFont('Helvetica-Bold',8);c.drawCentredString(230,Y(los+30),'Will Watts')
    c.showPage();c.save()
def slide(path):
    c=canvas.Canvas(path,pagesize=(720,540));Y=lambda y:540-y
    ol=[(272,120),(316,120),(404,120),(448,120)];sk=[(60,120,'X',(0,.6,.3)),(170,95,'H',(0,.6,.3)),(550,95,'Y',(0,.6,.3)),(660,120,'Z',(0,.6,.3)),(360,60,'Q',None),(300,60,'R',(.85,0,0))]
    D=[(262,165,'E'),(330,165,'N'),(390,165,'T'),(458,165,'E'),(318,215,'M'),(404,215,'W'),(170,205,'S'),(60,215,'C'),(660,215,'C'),(250,275,'FS'),(470,275,'BS')]
    c.setLineWidth(1.5)
    for pts,arrow in(([(262,155),(262,130,290,110,300,80)],1),([(404,205),(380,150),(376,90)],1),([(458,155),(470,120,440,90,420,70)],1),([(660,226),(655,270)],1),([(182,205),(230,215)],0)):
        p=c.beginPath();p.moveTo(pts[0][0],Y(pts[0][1]))
        for q in pts[1:]:
            if len(q)==6: p.curveTo(q[0],Y(q[1]),q[2],Y(q[3]),q[4],Y(q[5]))
            else: p.lineTo(q[0],Y(q[1]))
        c.setStrokeColorRGB(0,0,0);c.setFillColorRGB(0,0,0);c.drawPath(p)
        if arrow:
            e=pts[-1][-2:];a=(pts[-1][-4:-2] if len(pts[-1])==6 else pts[-2][-2:]);d=math.atan2(e[1]-a[1],e[0]-a[0]);p=c.beginPath();p.moveTo(e[0],Y(e[1]))
            for s in(2.7,-2.7): p.lineTo(e[0]+math.cos(d+s)*9,Y(e[1]+math.sin(d+s)*9))
            p.close();c.drawPath(p,fill=1,stroke=1)
    for x,y in ol: c.setFillColorRGB(1,1,1);c.ellipse(x-15,Y(y)-11,x+15,Y(y)+11,fill=1)
    c.rect(346,Y(131),28,22,fill=1)
    for x,y,t,col in sk: c.setFillColorRGB(*(col or (1,1,1)));c.ellipse(x-15,Y(y)-11,x+15,Y(y)+11,fill=1);c.setFillColorRGB(*((1,1,1) if col else B));c.setFont('Helvetica-Bold',12);c.drawCentredString(x,Y(y)-4,t);c.drawCentredString(x+.5,Y(y)-4.5,t)
    c.setFillColorRGB(*B);c.setFont('Helvetica-Bold',20)
    for x,y,t in D: c.drawCentredString(x,Y(y)-7,t)
    c.rect(560,Y(32),158,30,fill=0);c.setFont('Helvetica-Bold',15);c.drawCentredString(639,Y(23),'Under Falcon Fire')
    for x,h,rows in((2,'FRONT:',['-Ends- Contain','-Will- A gap']),(361,'COVERAGE:',['-Corners- Deep third','-Sam- Curl flat'])):
        c.rect(x,Y(536),357,226,fill=0);c.setFont('Helvetica-Bold',14);c.drawString(x+120,Y(330),h);c.setFont('Helvetica',11)
        for i,r in enumerate(rows): c.drawString(x+8,Y(352+i*18),r)
    c.showPage();c.save()
def make(d):
    os.makedirs(d,exist_ok=True);R=(.82,.16,.16);BL=(0,0,1)
    line=[(264,250,'',None),(285,250,'',None),(305.4,250,'C',None),(326,250,'',None),(347,250,'',None)]
    a=('TRIPS RT FALCON',line+[(305,288,'Q',None),(284,288,'H',R),(80,250,'X',None),(420,261,'Y',None),(470,261,'F',None),(530,261,'Z',None)],
       [([(80,244),(80,120)],B,'','arrow'),([(420,255),(420,190),(360,150)],B,'','arrow'),([(470,255),(470,215),(560,205)],B,'','arrow'),([(530,255),(530,140),(500,100)],B,'','arrow'),
        ([(278,284),(250,275,220,262,180,262)],BL,'dash','arrow'),([(264,244),(258,226)],B,'','block'),([(347,244),(353,226)],B,'','block')],[])
    b=('ACE LT 24 RIVER',line+[(305,288,'Q',None),(305,318,'H',R),(244,250,'Y',None),(368,250,'U',None),(120,250,'X',None),(500,262,'Z',None)],
       [([(494,262),(400,270),(330,276),(290,300)],B,'zig','arrow'),([(305,311),(300,280,270,250,262,200)],R,'','arrow'),([(244,244),(238,222)],B,'','block'),([(285,244),(279,224)],B,'','block'),([(120,244),(150,205)],B,'','block')],
       [(250,229,'E'),(288,229,'T'),(326,229,'N'),(362,229,'E'),(270,198,'W'),(308,198,'M'),(350,198,'S'),(120,185,'C'),(500,185,'C'),(250,140,'FS'),(380,140,'SS')])
    field(f'{d}/field.pdf',[a,b]);kick(f'{d}/kick.pdf');slide(f'{d}/slide.pdf')
    subprocess.run(['pdftoppm','-r','200','-f','1','-l','1','-H','980','-png',f'{d}/field.pdf',f'{d}/photo'],check=True)
    for n in os.listdir(d):
        if n.startswith('photo-'): os.replace(f'{d}/{n}',f'{d}/photo.png')
    c=canvas.Canvas(f'{d}/notes.pdf',pagesize=(612,792));c.setFont('Helvetica',14);c.drawString(72,700,'Week 4 reminders: bus leaves at 3:15.');c.showPage();c.save()
if __name__=='__main__':
    import sys;make(sys.argv[1] if len(sys.argv)>1 else '/tmp/pbfix')
