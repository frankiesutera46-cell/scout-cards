/* Juice Box Football: playbook import reader.
   Turns a playbook page (a PDF from Hudl, PowerPoint, Google Slides or any program that draws shapes, or a
   picture) into scout cards. It runs in the coach's browser: nothing is uploaded and no outside service is used.

   How it works, in three steps:
   1. Read the page into plain items: circles, boxes, words, lines (itemsFromPdf for drawn pages, itemsFromPicture
      for a photo or screenshot).
   2. Find each play on the page: the center and the linemen beside him, then who is around them (findPlays).
   3. Put it on Juice Box's field as a normal, editable card (toCard).
   Loaded by app.js only when a coach opens the import window. app.js owns the window itself. */
(function(){
'use strict';
var FW=720,CX=360,YPX=14,LX=12;
function hyp(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
function P(x,y){return {x:x,y:y}}
function med(a){if(!a.length)return 0;a=a.slice().sort(function(x,y){return x-y});return a[a.length>>1]}
function hex(c){return '#'+c.map(function(v){v=Math.max(0,Math.min(255,Math.round(v)));return (v<16?'0':'')+v.toString(16)}).join('')}
function rgb(h){return [1,3,5].map(function(i){return parseInt(h.substr(i,2),16)})}
function sat(h){var c=rgb(h);return Math.max.apply(0,c)-Math.min.apply(0,c)}
function lum(h){var c=rgb(h);return .299*c[0]+.587*c[1]+.114*c[2]}
function r1(v){return Math.round(v*10)/10}

/* ---------- 1a. A drawn PDF page -> paths and letters ---------- */
function mul(a,b){return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]]}
function ap(m,x,y){return {x:m[0]*x+m[2]*y+m[4],y:m[1]*x+m[3]*y+m[5]}}
function scaleOf(m){return Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]))||1}
function col(a){
  if(typeof a==='string')return /^#[0-9a-f]{6}$/i.test(a)?a.toLowerCase():'#000000';
  if(!a||a.length<3)return '#000000';return hex([a[0],a[1],a[2]]);
}
async function readPage(pg,O){
  var vp=pg.getViewport({scale:1}),list=await pg.getOperatorList(),st={m:vp.transform,sc:'#000000',fc:'#000000',lw:1,dash:0,fs:0,font:null,cs:0,ws:0,hs:1,ld:0,rise:0},stack=[];
  var tm=[1,0,0,1,0,0],tl=tm,cur=null,carry=null,out={w:vp.width,h:vp.height,paths:[],chars:[],imgs:[]},gid=0;
  function push(){stack.push(Object.assign({},st))}
  function pop(){if(stack.length)st=stack.pop()}
  function build(ops,co){
    var i=0,subs=[],s=null,last=carry,first=null,pt=function(){var p=ap(st.m,co[i],co[i+1]);i+=2;return p};
    ops.forEach(function(op){
      if(op===O.moveTo){last=first=pt();s={first:first,seg:[],closed:false};subs.push(s)}
      else if(op===O.rectangle){var x=co[i],y=co[i+1],w=co[i+2],h=co[i+3];i+=4;var c=[ap(st.m,x,y),ap(st.m,x+w,y),ap(st.m,x+w,y+h),ap(st.m,x,y+h)];subs.push({first:c[0],seg:[['l',c[1]],['l',c[2]],['l',c[3]]],closed:true});s=null;last=first=c[0]}
      else{
        if(op!==O.closePath&&(!s||s.closed)){s={first:last||P(0,0),seg:[],closed:false};subs.push(s)}
        if(op===O.lineTo){last=pt();s.seg.push(['l',last])}
        else if(op===O.curveTo){var a=pt(),b=pt();last=pt();s.seg.push(['c',a,b,last])}
        else if(op===O.curveTo2){var b2=pt(),a2=last;last=pt();s.seg.push(['c',a2,b2,last])}
        else if(op===O.curveTo3){var a3=pt();last=pt();s.seg.push(['c',a3,last,last])}
        else if(op===O.closePath&&s){s.closed=true;last=s.first}
      }
    });
    carry=last;return subs.filter(function(q){return q.seg.length});
  }
  function paint(st0,stroke,fill,close){
    if(!cur)return;gid++;
    cur.forEach(function(q){
      if(close)q.closed=true;
      var xs=[],ys=[],add=function(p){xs.push(p.x);ys.push(p.y)};add(q.first);
      q.seg.forEach(function(g){if(g[0]==='l')add(g[1]);else{var a=lastOf(q,g);[.25,.5,.75,1].forEach(function(t){add(bez(a,g,t))})}});
      var o={g:gid,first:q.first,seg:q.seg,closed:q.closed||(fill&&!stroke)||q.seg.length>2&&hyp(q.first,q.seg[q.seg.length-1].slice(-1)[0])<.1,s:stroke,f:fill,sc:st0.sc,fc:st0.fc,lw:st0.lw*scaleOf(st0.m),dash:st0.dash,
        x0:Math.min.apply(0,xs),x1:Math.max.apply(0,xs),y0:Math.min.apply(0,ys),y1:Math.max.apply(0,ys)};
      o.w=o.x1-o.x0;o.h=o.y1-o.y0;o.x=(o.x0+o.x1)/2;o.y=(o.y0+o.y1)/2;o.ops=q.seg.map(function(g){return g[0]}).join('');out.paths.push(o);
    });
    cur=null;
  }
  for(var k=0;k<list.fnArray.length;k++){
    var f=list.fnArray[k],a=list.argsArray[k];
    if(f===O.save)push();
    else if(f===O.restore)pop();
    else if(f===O.transform)st.m=mul(st.m,a);
    else if(f===O.paintFormXObjectBegin){push();if(a[0])st.m=mul(st.m,a[0])}
    else if(f===O.paintFormXObjectEnd)pop();
    else if(f===O.setLineWidth)st.lw=a[0];
    else if(f===O.setDash)st.dash=a[0]&&a[0].length&&a[0].some(function(v){return v>0})?1:0;
    else if(f===O.setGState){(a[0]||[]).forEach(function(q){if(q[0]==='LW')st.lw=q[1];else if(q[0]==='D')st.dash=q[1]&&q[1][0]&&q[1][0].length?1:0;else if(q[0]==='Font'){st.font=q[1][0];st.fs=q[1][1]}})}
    else if(f===O.setStrokeRGBColor)st.sc=col(a.length===1?a[0]:a);
    else if(f===O.setFillRGBColor)st.fc=col(a.length===1?a[0]:a);
    else if(f===O.constructPath){var nw=build(a[0],a[1]);cur=cur?cur.concat(nw):nw}
    else if(f===O.stroke)paint(st,true,false);
    else if(f===O.closeStroke)paint(st,true,false,true);
    else if(f===O.fill||f===O.eoFill)paint(st,false,true);
    else if(f===O.fillStroke||f===O.eoFillStroke)paint(st,true,true);
    else if(f===O.closeFillStroke||f===O.closeEOFillStroke)paint(st,true,true,true);
    else if(f===O.endPath)cur=null;
    else if(f===O.beginText){tm=[1,0,0,1,0,0];tl=tm}
    else if(f===O.setCharSpacing)st.cs=a[0];
    else if(f===O.setWordSpacing)st.ws=a[0];
    else if(f===O.setHScale)st.hs=a[0]/100;
    else if(f===O.setLeading)st.ld=-a[0];
    else if(f===O.setFont){st.font=a[0];st.fs=a[1]}
    else if(f===O.setTextRise)st.rise=a[0];
    else if(f===O.moveText){tl=mul(tl,[1,0,0,1,a[0],a[1]]);tm=tl}
    else if(f===O.setLeadingMoveText){st.ld=a[1];tl=mul(tl,[1,0,0,1,a[0],a[1]]);tm=tl}
    else if(f===O.setTextMatrix){tm=a.length===1?a[0]:a;tm=Array.from(tm);tl=tm}
    else if(f===O.nextLine){tl=mul(tl,[1,0,0,1,0,st.ld]);tm=tl}
    else if(f===O.showText||f===O.showSpacedText){
      (a[0]||[]).forEach(function(g){
        if(typeof g==='number'){tm=mul(tm,[1,0,0,1,-g/1000*st.fs*st.hs,0]);return}
        if(!g)return;
        var adv=((g.width||0)/1000*st.fs+(g.isSpace?st.ws:0)+st.cs)*st.hs,m=mul(st.m,tm),p0=ap(m,0,st.rise),p1=ap(m,(g.width||0)/1000*st.fs*st.hs,st.rise),sz=Math.abs(st.fs)*scaleOf(m),up=ap(m,0,st.rise+st.fs*.35);
        if(g.unicode&&g.unicode.trim())out.chars.push({t:g.unicode,x0:Math.min(p0.x,p1.x),x1:Math.max(p0.x,p1.x),y:up.y,sz:sz,col:st.fc,turn:Math.abs(p1.y-p0.y)>Math.abs(p1.x-p0.x)});
        tm=mul(tm,[1,0,0,1,adv,0]);
      });
    }
    else if(f===O.paintImageXObject||f===O.paintInlineImageXObject||f===O.paintImageXObjectRepeat||f===O.paintJpegXObject){
      var c=[ap(st.m,0,0),ap(st.m,1,1)];out.imgs.push({x0:Math.min(c[0].x,c[1].x),x1:Math.max(c[0].x,c[1].x),y0:Math.min(c[0].y,c[1].y),y1:Math.max(c[0].y,c[1].y)});
    }
  }
  return out;
}
function lastOf(q,g){var i=q.seg.indexOf(g);if(i<=0)return q.first;var p=q.seg[i-1];return p[p.length-1]}
function bez(a,g,t){var u=1-t;return P(u*u*u*a.x+3*u*u*t*g[1].x+3*u*t*t*g[2].x+t*t*t*g[3].x,u*u*u*a.y+3*u*u*t*g[1].y+3*u*t*t*g[2].y+t*t*t*g[3].y)}
function toWords(ch){
  // bold and shadowed letters are often printed twice, a hair apart: keep one
  var at={};ch=ch.filter(function(c){var q=c.sz*.12,X=Math.round(c.x0/q),Y=Math.round(c.y/q);for(var a=-1;a<2;a++)for(var b=-1;b<2;b++){var L=at[c.t+(X+a)+'_'+(Y+b)];if(L&&L.some(function(o){return Math.abs(o.x0-c.x0)<q&&Math.abs(o.y-c.y)<q&&Math.abs(o.sz-c.sz)<q})){return false}}(at[c.t+X+'_'+Y]=at[c.t+X+'_'+Y]||[]).push(c);return true});
  var W=[],w=null;
  ch.forEach(function(c){
    if(c.turn)return;
    if(w&&Math.abs(c.y-w.y)<c.sz*.25&&Math.abs(c.sz-w.sz)<c.sz*.25&&c.x0-w.x1>-c.sz*.35&&c.x0-w.x1<c.sz*.17){w.t+=c.t;w.x1=Math.max(w.x1,c.x1);return}
    w={t:c.t,x0:c.x0,x1:c.x1,y:c.y,sz:c.sz,col:c.col};W.push(w);
  });
  W.forEach(function(o){o.t=o.t.trim();o.x=(o.x0+o.x1)/2});
  return W.filter(function(o){return o.t});
}

/* Hudl draws play names and the assignment table as letter shapes, not text. Each letter always has the same
   shape, so a table of shapes reads them exactly. A shape that is not in the table is compared as a picture. */
var GLYPHS={"l4|l28":[["#","clcl0o2eebsbqlnz",0.68]],"lc2l2c12l3":[["d","z0zwtwiz2s6ch9tc",0.58]],"c16|c16":[["O","sii37iiwziiz0ii0",0.55]],"c14l7c14l":[["G","sbi38oqvzjiz0iq1",0.54]],"lc4l2|lc6l7":[["R","7foee300t2werz7z",0.52]],"l12":[["E","y0y38frf8izwzz00",0.47],["E","x0x36fqf6izwzz00",0.63],["X","6z0z1070r0khzzhl",0.73],["x","hcq0lhzzhl0zeh80",0.81],["N","b0sqs0z0rz757z00",0.54],["H","707fs0z0sz7i7z00",0.51],["X","80hcw0lgsz7z0z10",0.58],["N","0z00okpkz0pzbdaz",0.53],["H","0z00beoez0ozojbz",0.53],["E","0z00y5d5tedjduzz",0.48],["N","0z00ururz0uz545z",0.7],["H","z0zzti6i0z606ft0",0.7]],"l8":[["T","z0z3l3lzeze30300",0.52],["V","70iuius0z0mzdz00",0.68],["v","mzez0060htitt0z0",0.79],["T","k3kzfzf30300z0z3",0.71],["T","c50500z0z5n5nzcz",0.5],["V","o0z0nzcz00b0hnin",0.69]],"l4|l11":[["4","6ol36osozrszlr0p",0.52],["4","5om45orzmr0or0zo",0.73],["4","jmj8jm0rj0tmzrtz",0.55]],"c12l6c14l":[["5","7qgwpg8ib3pcysay",0.46]],"l4|l8":[["A","blolh3m0tzpp6zd0",0.59],["A","blolh30zl0zzqo5z",0.78],["A","dmmmh7azb0o0pzcr",0.58]],"c18lc20l":[["s","r9c5tipy9rouei62",0.57]],"c10lc12lc10lc10l":[["3","27n0ogtx0qrsbfi3",0.46]],"l6":[["L","909wzwzz0z009090",0.43],["L","0z00707wzwzz0z0z",0.58],["L","0z00e0euzuzz0z0z",0.44]],"lc8l2|lc8l2":[["D","7wntrab300t4xqcz",0.52]],"c12l|c15l":[["Q","imsg5glqwzgxg0tt",0.76]],"lc6l2|l2c4l6":[["R","6gpep56300y9zz6j",0.67]],"c4l|c16l2c6l":[["e","se6etw6v55t46ijv",0.79]],"c9l|c6lc2l2c10lc6l":[["a","sgevsgt2zy8y6hi4",0.74]],"c10l|lc2l2c12l3":[["d","tg9eiwz0uzcy2gna",0.58]],"l7c4lc4l4":[["t","b9k0zckuvwvzey0c",0.4]],"l2c6l3c6l4":[["h","707dqazhshkc9f0z",0.52],["u","sysu9y0p7pfvqrz0",0.71],["n","7175q1zasak4980z",0.71]],"c14|c10|c39l":[["g","us7vo5q9nhun2q36",0.63]],"c16lc16l":[["s","5qtp8hl0s989xkpy",0.72]],"l16":[["M","vzv3gz430z70isz0",0.85],["w","00arg0prv0rzi8cz",1.22],["W","409rj0qrz0ozi87z",0.83],["M","90iqz0uzu3gz530z",0.69],["M","z0rzr8fz880zb0ik",0.7],["W","009sg0qsw0rzh7bz",1.08]],"c8|c8":[["O","5hiwuhi30hi0zhiz",0.76]],"l10":[["F","z0z373sfsi7i0z00",0.59],["Z","zz0z0w2320z07wzw",0.65],["Z","3530z0duzuzz0tn5",0.49],["F","0z00z0d5detedjdz",0.48],["Y","nzczcka0ididz0nk",0.59]],"c10lc16l":[["c","sb98mvupoy1p55s3",0.77]],"l7":[[",","zfez0zgf2f20z0zf",0.41],["7","00z0z2cz4zr30300",0.45]],"c10l|l4c14l3":[["p","6kqlh30z82n1xjcp",0.58]],"l5c6lc4l6":[["f","bz0db7k0z0s3kakd",0.38]],"c8|c16":[["o","ti97ivziiz1o45p1",0.79]],"lc6lc6l6":[["y","z0hv5z1z4wdt00ik",0.58]],"l3c4lc2l3":[["r","01a1b7k2z0z5ag0z",0.46]],"lc5l2|lc4l2|lc6lc8l2":[["B","6frb6wqkj0y9wkvw",0.67]],"c10l|l2c12l4":[["q","t696dnt6np2jc1u0",0.58]],"l13":[["k","00607nxazzrz6r0z",0.54],["K","6z0z606ix0idtz6n",0.7]],"l2c14lc12l5":[["5","v3ibznby5rqunf2j",0.66]],"l9":[["Y","fk0060igz0kkkzfz",0.73],["Y","70ifs0z0lzezek00",0.57]],"lc8l3c8l2":[["U","606riwtrz0uway0o",0.69],["U","708shwrsz0vway0p",0.5]],"lc6l2|lc8l2":[["D","5wpsp753d0t4ypdz",0.72]],"c6l3c10lc22l":[["3","4qqks9f392xbzniz",0.68]],"l4c10l3c6l3c6l2":[["m","0z45j5y5van6ga76",1.26]],"l4c14lc14l4":[["G","ziuv1pi0ub96dvuo",0.73]],"c14lc16l":[["C","zoiz0hi0s8d46onv",0.71]],"c10l|l2c12l2c2l2":[["b","6ttmhc60i9zmiz0z",0.58]],"l14":[["K","707ip0kcrzfg7z00",0.54],["K","0z00bdn0mdozfjbz",0.55],["X","ch10ibn0nhpzim0z",0.58]],"lc4l2|lc8l4":[["P","8goef300u3zaoj8z",0.5]],"l5c2l5":[["1","0z0wd40592n0nwzz",0.34],["1","1z1wf40581m0mwzz",0.46]],"c12|c16|c24":[["8","q7b4sq8opuhz4dt2",0.48]],"c22lc18l":[["S","s995lfvw2tdvfi53",0.68]],"lc4l2|lc4l2|lc4lc4l2":[["B","7fq97fou7it2ngux",0.52]],"c14lc12l":[["C","rbd47oiwsnby0ii0",0.54]],"c14l|c26l":[["6","7nmwmhr78gyj1rj0",0.46],["9","scd3di8srj1gy8gz",0.46]],"lc6lc4l2":[["J","z0zqiz7y0vbvovr0",0.46]],"lc10lc12l3":[["2","0zanr8b562u2pj7w",0.46]],"c18lc16l":[["S","r9h3lgvx0psq8fb1",0.5]],"lc8l2|l2c6l3":[["P","bgmfo8f50zu2uibl",0.56]],"c2lc2l|c4lc4l":[["0","n8c8iun8i0z9vx4x",0.47]],"lc3l2|lc4l2|lc12l2":[["B","benabuml00xbxkqy",0.54]],"l2c2l3c4l":[["U","00b0iuoqz0uxiz0q",0.52]],"lc4lc4l3c8lc8l2":[["C","ncd6iuzmpy1u43v3",0.5]],"lc6l2|l3c6l3c2l":[["R","bglfl6bgf0xeqjgl",0.56]],"lc4lc4lc4l5c4lc6l2":[["5","bpltif2ew5gbzo5x",0.47]],"c15lc16l":[["s","paebxlpydsmo3db1",0.59]],"lc4lc2lc8l3c18l2":[["3","bpnqheh508p1qhvx",0.46]],"l4c4lc8l2c6lc4l3":[["G","ghrw0qa1y9m6c9mt",0.5]],"c4lc4l|c8lc8l":[["O","bqmth509h0y5vw4w",0.51]],"lc2lc2l2|lc2lc2l2":[["D","bumtoaf500u3zohz",0.53]],"c20lc16l":[["S","o9i5ngux1tmt7gp1",0.51]],"c8|c8|c16":[["8","iei5ieijiu3dyazp",0.47]],"c2lc4l|lc2lc8lc4lc6l2":[["6","crmjnacgrezp09t2",0.47]],"c2lc4lc5l|c9lc8lc3l":[["Q","hlk6crhlow0pg0wp",0.53]],"l2c12lc14l2":[["2","zzcmt9a526p1xeas",0.64]],"c8lc4l":[["(","pzev2m1de4z1dhzy",0.2],[")","a0l4xdymlv0ymh01",0.2]]};
function glyphKey(subs){
  var x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;subs.forEach(function(q){x0=Math.min(x0,q.x0);x1=Math.max(x1,q.x1);y0=Math.min(y0,q.y0);y1=Math.max(y1,q.y1)});
  var w=x1-x0||1,h=y1-y0||1,pts=[];
  subs.forEach(function(q){pts.push(q.first);q.seg.forEach(function(g){pts.push(g[g.length-1])})});
  var step=Math.max(1,pts.length/8),v=[];for(var i=0;i<8;i++){var p=pts[Math.min(pts.length-1,Math.floor(i*step))];v.push(Math.round((p.x-x0)/w*35),Math.round((p.y-y0)/h*35))}
  return {sig:subs.map(function(q){return q.ops}).join('|').replace(/(.)\1*/g,function(m,c){return c+(m.length>1?m.length:'')}),v:v,x0:x0,x1:x1,y0:y0,y1:y1,w:x1-x0,h:y1-y0};
}
function glyphChar(k){
  if(k.sig==='l4'||k.sig==='l3'){var q=k.w/(k.h+.01);if(k.top&&q<1.4)return "'";return q>1.6?'-':q>.6?'.':'\u0001'} // a plain bar: I or l, settled by its neighbors
  if(k.sig==='l4|l4'&&k.v[1]>25)return '!';
  if(k.sig==='l4|l4')return k.w/k.h<.35?'i':':';
  var L=GLYPHS[k.sig],best=null,bd=1e9;
  (L||[]).forEach(function(e){var d=0;for(var i=0;i<16;i++)d=Math.max(d,Math.abs(parseInt(e[1].charAt(i),36)-k.v[i]));d+=Math.abs(Math.log((k.w+.01)/(k.h+.01)/(e[2]||1)))*6;if(d<bd){bd=d;best=e[0]}});
  return bd<=5?best:null;
}
// Letter shapes on a page -> [{t,x0,x1,y0,y1}] rows of text
function outlineRows(paths,skip){
  var by={},L=[];
  paths.forEach(function(p){if(p.f&&!p.s&&!(skip&&skip(p)))(by[p.g]=by[p.g]||[]).push(p)});
  Object.keys(by).forEach(function(g){var k=glyphKey(by[g]);if(k.h<22&&k.w<24&&k.h>.25){k.subs=by[g];L.push(k)}});
  L.sort(function(a,b){return a.y1-b.y1||a.x0-b.x0});
  var rows=[];
  L.filter(function(k){return k.h>3.2}).forEach(function(k){var r=null;rows.forEach(function(q){if(!r&&Math.min(q.y1,k.y1)-Math.max(q.y0,k.y0)>.45*Math.min(q.y1-q.y0,k.h))r=q});if(!r){r={y0:k.y0,y1:k.y1,L:[]};rows.push(r)}r.L.push(k);r.y0=Math.min(r.y0,k.y0);r.y1=Math.max(r.y1,k.y1)});
  L.filter(function(k){return k.h<=3.2}).forEach(function(k){var c=(k.y0+k.y1)/2;rows.forEach(function(q){if(c>q.y0-1&&c<q.y1+2&&!k.used){q.L.push(k);k.used=1}})});
  return rows.map(function(r){
    r.L.sort(function(a,b){return a.x0-b.x0});var miss=0,parts=[],cells=[],tall=function(L){return Math.max.apply(0,L.map(function(k){return k.h}))};
    r.L.forEach(function(k){var c=cells[cells.length-1];if(!c||k.x0-c[c.length-1].x1>tall(c.slice(-5).concat([k]))*2)cells.push([k]);else c.push(k)});
    cells.forEach(function(L){
      var hh=tall(L),low=L.filter(function(k){return k.h<hh*.82&&k.h>hh*.3}).length>L.length*.25&&L.length>3,gp=L.slice(1).map(function(k,i){return (k.x0-L[i].x1)/hh}),wide=hh<9&&gp.some(function(g){return g>=.45})&&!gp.some(function(g){return g>.34&&g<.45}),sp=(wide?.4:low?.36:.26)*hh,top=Math.min.apply(0,L.map(function(k){return k.y0})),cur={t:'',x0:L[0].x0,x1:L[L.length-1].x1,y0:r.y0,y1:r.y1};
      L.forEach(function(k,i){k.top=(k.y0+k.y1)/2<top+hh*.42&&k.h<hh*.5;var c=glyphChar(k);if(!c){c=k.h<=3.2?'':guessShape(k);miss++}if(i&&k.x0-L[i-1].x1>sp)cur.t+=' ';cur.t+=c});
      parts.push(cur)});
    parts.forEach(function(p){p.t=p.t.replace(/[^\s\-]+/g,function(w){var low=(w.match(/[a-z]/g)||[]).length,up=(w.match(/[A-Z0-9]/g)||[]).length;
      w=w.replace(/\u0001/g,function(m,i){return i===0?(w.length>1&&/[a-z]/.test(w.charAt(1))&&w.charAt(1)!=='f'&&w.charAt(1)!=='n'&&w.charAt(1)!=='t'?'l':'I'):low&&low>=up?'l':'I'});
      if(/^\d[\dO]*$/.test(w))w=w.replace(/O/g,'0'); // 2025, not 2O25
      if(/^[A-Z]+0[A-Z]*$|^0[A-Z]+$/.test(w)&&w.length>1)w=w.replace(/0/g,'O'); // TO, not T zero
      w=w.replace(/^OU(?=[AEI][A-Z])(?!OUACH)/,'QU'); // QUEEN, not OUEEN: a thin tail
      if(low>=up&&w.length>2)w=w.charAt(0)+w.slice(1).replace(/V/g,'v');if(/^Vs\.?$/.test(w))return 'vs';
      return !low||up>low?w.replace(/[vzx]/g,function(c){return w==='vs'?c:c.toUpperCase()}):w})});
    return {y0:r.y0,y1:r.y1,parts:parts,miss:miss,L:r.L};
  });
}
function guessShape(k){
  try{var c=document.createElement('canvas'),s=24/k.h;c.width=Math.max(4,Math.ceil(k.w*s));c.height=24;var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,24);x.fillStyle='#000';x.beginPath();
    var q=function(p){return [(p.x-k.x0)*s,(p.y-k.y0)*s]};
    k.subs.forEach(function(b){x.moveTo.apply(x,q(b.first));b.seg.forEach(function(g){if(g[0]==='l')x.lineTo.apply(x,q(g[1]));else x.bezierCurveTo.apply(x,q(g[1]).concat(q(g[2]),q(g[3])))});x.closePath()});x.fill('evenodd');
    var d=x.getImageData(0,0,c.width,24),b=new Uint8Array(c.width*24);for(var i=0;i<b.length;i++)b[i]=d.data[i*4]<128?1:0;
    return readLetter(b,c.width,24,'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789jqxz',true).t||'';
  }catch(e){return ''}
}

/* ---------- drawn page -> items ---------- */
function isRing(p){
  if(!p.closed||p.w<3||p.h<3||p.w/p.h>2.1||p.h/p.w>1.7||!/^c{4,16}l?$/.test(p.ops))return false;
  var pts=[p.first];p.seg.forEach(function(g){var a=lastOf(p,g);if(g[0]==='c')pts.push(bez(a,g,.5));pts.push(g[g.length-1])});
  return pts.every(function(q){var d=Math.hypot((q.x-p.x)/(p.w/2),(q.y-p.y)/(p.h/2));return Math.abs(d-1)<.09});
}
function isBox(p){
  if(!p.closed||!/^l{3,4}$/.test(p.ops)||p.w<3||p.h<3)return false;
  var q=[p.first].concat(p.seg.map(function(g){return g[1]})),ar=0;q.forEach(function(a,i){var b=q[(i+1)%q.length];ar+=a.x*b.y-b.x*a.y});if(Math.abs(ar/2)<p.w*p.h*.9)return false; // a square-cornered arrowhead is not a box
  return q.every(function(q){return (Math.abs(q.x-p.x0)<.4||Math.abs(q.x-p.x1)<.4)&&(Math.abs(q.y-p.y0)<.4||Math.abs(q.y-p.y1)<.4)});
}
function rawPts(p){return [p.first].concat(p.seg.map(function(g){return g[g.length-1]}))}
function wavy(r){
  var v=[],t=[],i;for(i=1;i<r.length;i++){var d=P(r[i].x-r[i-1].x,r[i].y-r[i-1].y);if(Math.hypot(d.x,d.y)>.3)v.push(d)}
  for(i=1;i<v.length;i++)t.push(Math.atan2(v[i-1].x*v[i].y-v[i-1].y*v[i].x,v[i-1].x*v[i].x+v[i-1].y*v[i].y));
  if(t.length<5)return false;var big=0,alt=0;t.forEach(function(x,j){if(Math.abs(x)>.7)big++;if(j&&x*t[j-1]<0)alt++});
  return big>.7*t.length&&alt>.6*(t.length-1);
}
// The middle of a zigzag, as a few straight legs
function unwave(raw,unit){
  var mid=[],i,k=[raw[0]];for(i=1;i<raw.length-2;i++)mid.push(P((raw[i].x+raw[i+1].x)/2,(raw[i].y+raw[i+1].y)/2));
  for(i=1;i<mid.length-3;i++){var a=mid[Math.max(0,i-3)],b=mid[i],d=mid[Math.min(mid.length-1,i+3)],A=P(b.x-a.x,b.y-a.y),B=P(d.x-b.x,d.y-b.y),n=Math.hypot(A.x,A.y)*Math.hypot(B.x,B.y);
    if(n&&(A.x*B.x+A.y*B.y)/n<.8&&hyp(b,k[k.length-1])>unit)k.push(b)}
  k.push(raw[raw.length-1]);return k;
}
function itemsFromPdf(R){
  var I={w:R.w,h:R.h,rings:[],boxes:[],words:toWords(R.chars),lines:[],long:[],los:[],panels:[],imgs:R.imgs,out:R.paths,raster:false},tips=[],fills={};
  var pos=function(o){return Math.round(o.x*2)+','+Math.round(o.y*2)};
  R.paths.forEach(function(p){if(p.f&&(isRing(p)||isBox(p))&&p.w<R.w*.2)fills[pos(p)]=p.fc});
  R.paths.forEach(function(p){
    if(p.s&&!p.closed&&p.ops==='l'){var dx=Math.abs(p.w),dy=Math.abs(p.h);
      if((dy<.8&&dx>R.w*.24)||(dx<.8&&dy>R.h*.24)){
        if(dy<.8){var c=rgb(p.sc);if(Math.abs(c[0]-102)<4&&Math.abs(c[1]-102)<4&&c[2]>250){if(!I.los.some(function(q){return Math.abs(q.y-p.y)<1&&Math.abs(q.x0-p.x0)<1}))I.los.push(p)}
          if(dx>R.w*.3&&lum(p.sc)>90){I.long.push(p);return}}
        if(lum(p.sc)>120||dx>R.w*.8)return}}
    var ring=isRing(p),bx=!ring&&isBox(p);
    if((ring||bx)&&p.s&&!p.f&&lum(p.sc)>165&&sat(p.sc)<30)return; // yard number outlines
    if((ring||bx)&&(p.s||(p.f&&sat(p.fc)>60&&ring))&&p.w<R.w*.12){(ring?I.rings:I.boxes).push({x:p.x,y:p.y,w:p.w,h:p.h,fill:fills[pos(p)]||''});return}
    if(bx&&p.s&&p.w>=R.w*.12){I.panels.push(p);return}
    if(bx&&!p.s)return;
    if(p.closed){if(p.f&&p.w<R.w*.06&&p.h<R.h*.06&&/^[lc]{2,6}$/.test(p.ops)&&(p.s||p.seg.length<=5))tips.push({p:p,pts:rawPts(p),col:p.fc,dot:ring});return}
    if(!p.s||p.f&&!/c|l/.test(p.ops))return;
    I.lines.push(p);
  });
  // Hudl marks kickers, returners and the ball with triangles the size of a player
  if(I.los.length){var tri=12.3*I.los[0].w/547.1;tips.slice().forEach(function(q){var p=q.p;if(!/^l{2,3}$/.test(p.ops)||Math.abs(p.w-tri)>.5||Math.abs(p.h-tri)>.5)return;
    tips.splice(tips.indexOf(q),1);if(!I.rings.some(function(o){return hyp(o,p)<1}))I.rings.push({x:p.x,y:p.y,w:p.w,h:p.h,fill:p.fc,tri:1})});
    I.words=I.words.filter(function(w){return !(w.t==='Aa'&&lum(w.col)>140)})} // an empty text box prints as a grey Aa
  // defenders drawn as an X: two short strokes that cross in the middle
  var dg=I.lines.filter(function(p){return p.ops==='l'&&p.w>3&&p.h>3&&p.w<R.w*.04&&p.w/p.h<1.8&&p.h/p.w<1.8}),gone=[];
  dg.forEach(function(a,i){for(var j=i+1;j<dg.length;j++){var b=dg[j];if(gone.indexOf(a)>=0||gone.indexOf(b)>=0||hyp(a,b)>a.w*.15||Math.abs(a.w-b.w)>a.w*.25)continue;
    var s=function(p){return (rawPts(p)[1].x-p.first.x)*(rawPts(p)[1].y-p.first.y)};if(s(a)*s(b)>=0||I.rings.concat(I.boxes).some(function(o){return hyp(o,a)<o.h*.5}))continue;
    gone.push(a,b);I.words.push({t:'X',x:a.x,y:a.y,x0:a.x0,x1:a.x1,sz:a.h*1.35,col:a.sc})}});
  if(gone.length)I.lines=I.lines.filter(function(p){return gone.indexOf(p)<0});
  // rules that divide a page into cells: long straight lines, thin bars and the sides of large boxes
  I.div=[];R.paths.forEach(function(p){
    var line=p.s&&p.ops==='l'||p.f&&/^l{3,4}$/.test(p.ops)&&Math.min(p.w,p.h)<2.5;
    if(line){if(p.h<2.5&&p.w>R.w*.2)I.div.push({h:1,at:p.y,a:p.x0,b:p.x1,lw:Math.max(p.lw||0,p.f?p.h:0),dk:lum(p.s?p.sc:p.fc)<150});else if(p.w<2.5&&p.h>R.h*.1)I.div.push({at:p.x,a:p.y0,b:p.y1,lw:p.lw,dk:1})}
    else if(isBox(p)&&p.w>R.w*.25&&p.h<R.h*.95&&p.w<R.w*.98){[p.y0,p.y1].forEach(function(y){I.div.push({h:1,at:y,a:p.x0,b:p.x1,box:1,dk:1})});[p.x0,p.x1].forEach(function(x){if(p.h>R.h*.1)I.div.push({at:x,a:p.y0,b:p.y1,box:1,dk:1})})}
  });
  // a black yard grid: four or more matching lines at one spacing. Dozens of matching short dashes are hash marks. A line right under a word is an underline
  var flat=I.lines.filter(function(p){return p.ops==='l'&&p.h<.8}),drop=[];
  flat.filter(function(p){return p.w>R.w*.2}).forEach(function(p){var m=flat.filter(function(q){return Math.abs(q.x0-p.x0)<2&&Math.abs(q.x1-p.x1)<2}).map(function(q){return q.y}).sort(function(a,b){return a-b}),ev=0,i;
    for(i=2;i<m.length;i++){var k=m[i]-m[i-1];if(k>3&&k<R.h*.09&&Math.abs(k-(m[i-1]-m[i-2]))<k*.08)ev++}
    if(ev>1){drop.push(p);I.long.push(p);I.div=I.div.filter(function(d){return !(d.h&&!d.box&&Math.abs(d.at-p.y)<.5&&Math.abs(d.a-p.x0)<2)})}});
  flat.filter(function(p){return p.w<R.w*.03}).forEach(function(p){if(flat.filter(function(q){return Math.abs(q.w-p.w)<.3&&Math.abs(q.x-p.x)<.6}).length>7||I.words.some(function(w){return p.y>w.y&&p.y-w.y<w.sz*.75&&Math.abs(w.x-p.x)<w.sz*.4&&Math.abs(w.x1-w.x0-p.w)<w.sz*.5}))drop.push(p)});
  if(drop.length)I.lines=I.lines.filter(function(p){return drop.indexOf(p)<0});
  // the same circle drawn twice (once filled, once outlined) counts once
  ['rings','boxes'].forEach(function(k){var L=[];I[k].forEach(function(o){var q=L.filter(function(e){return Math.abs(e.x-o.x)<1&&Math.abs(e.y-o.y)<1&&Math.abs(e.w-o.w)<e.w*.25})[0];if(q){if(!q.fill)q.fill=o.fill}else L.push(o)});I[k]=L});
  var seen={};I.lines=I.lines.filter(function(p){var k=p.ops+[p.x0,p.x1,p.y0,p.y1].map(function(v){return Math.round(v)}).join(',')+(p.first.x<p.x)+(p.first.y<p.y)+p.sc;if(seen[k])return false;return seen[k]=1}); // the same line printed twice
  I.tips=tips;
  return I;
}
// Lines of one play: caps found, zigzags straightened. u = player size on the page
function dressLines(I,F){
  var u=F.sz,inF=function(p){return p.x1>F.x0+1.5&&p.x0<F.x1-1.5&&p.y1>F.y0+1&&p.y0<F.y1-1},L=I.lines.filter(inF),caps=[],heads=[],body=[];
  if(I.raster)return L.map(function(l){return {p:l.p.slice(),t:l.p.slice(1).map(function(){return null}),st:l.sts||l.p.slice(1).map(function(){return l.st}),end:l.end,start:l.start||'none',c:l.c}});
  L=L.filter(function(p){return !(lum(p.sc)>165&&sat(p.sc)<30)}); // hash ticks
  var lws=med(L.map(function(p){return p.lw}));
  L.forEach(function(p){
    if(p.lw<lws*.45&&!(sat(p.sc)>60)&&lum(p.sc)>100)return; // hash ticks and number outlines
    if(lum(p.sc)>165&&sat(p.sc)<30)return;
    var r=rawPts(p);
    if(r.length===3&&Math.max(p.w,p.h)<u*.82){var a=hyp(r[0],r[1]),b=hyp(r[1],r[2]),c=hyp(r[0],r[2]);if(Math.abs(a-b)<u*.05&&c>1.75*Math.max(a,b)*.98&&c>u*.4){caps.push({at:r[1],p:p});return}if(Math.abs(a-b)<u*.12&&c<1.8*a&&a<u*.7){heads.push({at:r[1],p:p,open:1});return}}
    body.push(p);
  });
  // a short straight bar whose middle sits on another line's end is a block
  body=body.filter(function(p){if(p.ops!=='l'||Math.max(p.w,p.h)>u*.95)return true;var m=P(p.x,p.y),hit=body.some(function(q){if(q===p||Math.max(q.w,q.h)<u*.5)return false;var r=rawPts(q);return [r[0],r[r.length-1]].some(function(e){return hyp(e,m)<u*.12})});if(hit)caps.push({at:m,p:p});return !hit});
  var tips=I.tips.filter(function(t){return inF(t.p)&&Math.max(t.p.w,t.p.h)<u*(F.hudl||t.dot?.8:1.4)}); // a filled circle as big as a man is the man
  var segs=body.map(function(p){
    var raw=rawPts(p),pts=[raw[0]],th=[],st=p.dash?'dashed':'solid';
    if(wavy(raw)){pts=unwave(raw,u*.65);th=pts.slice(1).map(function(){return null});st='zig'}
    else p.seg.forEach(function(g){var a=pts[pts.length-1];if(g[0]==='l'){if(hyp(a,g[1])>.05){pts.push(g[1]);th.push(null)}}
      else if(hyp(a,g[3])<u*2.4){pts.push(g[3]);th.push(bez(a,g,.5))}else{pts.push(bez(a,g,.5),g[3]);th.push(bez(a,g,.25),bez(a,g,.75))}});
    var end=function(e){
      if(caps.some(function(c){return hyp(c.at,e)<u*.12}))return 'block';
      if(heads.some(function(c){return hyp(c.at,e)<u*.2}))return 'arrow';
      var t=tips.filter(function(t){return Math.min.apply(0,t.pts.map(function(q){return hyp(q,e)}))<u*.14||hyp(P(t.p.x,t.p.y),e)<Math.max(u*.32,Math.max(t.p.w,t.p.h)*.55)})[0];return t?(t.dot?'dot':'arrow'):'none'};
    var tip=function(e){var t=tips.filter(function(t){return hyp(P(t.p.x,t.p.y),e)<Math.max(u*.45,Math.max(t.p.w,t.p.h)*.6)})[0];return t&&!t.dot?t.pts:null};
    return {p:pts,t:th,st:th.map(function(){return st}),end:end(pts[pts.length-1]),start:end(pts[0]),c:p.sc,tip:tip};
  }).filter(function(s){return s.t.length});
  // a bar across the middle of a line (block first, then release): the line runs through it and the bar is kept as a mark
  caps.forEach(function(k){var hit=[];segs.forEach(function(s){if(hyp(s.p[0],k.at)<u*.12)hit.push([s,'start']);if(hyp(s.p[s.p.length-1],k.at)<u*.12)hit.push([s,'end'])});
    if(hit.length!==2||hit[0][0]===hit[1][0])return;hit.forEach(function(h){h[0][h[1]]='none'});var r=rawPts(k.p);segs.push({p:r,t:r.slice(1).map(function(){return null}),st:r.slice(1).map(function(){return 'solid'}),end:'none',start:'none',c:k.p.sc,tip:function(){return null},bar:1})});
  return segs;
}
function flip(s){return {p:s.p.slice().reverse(),t:s.t.slice().reverse(),st:s.st.slice().reverse(),end:s.start,start:s.end,c:s.c,tip:s.tip}}

/* ---------- 2. Find the plays ---------- */
// A center (a box, or the middle of five) with matching linemen beside him
function findLines(I){
  var found=[];
  // a picture where the center could not be made out, between two guards that could: he stands halfway
  if(I.raster&&I.words&&!I.midC){I.midC=1;var gd=function(t){return I.words.filter(function(w){return w.t===t}).map(function(w){return I.rings.filter(function(o){return hyp(o,w)<o.h*.4})[0]}).filter(Boolean)};
    [['LG','RG',2],['LT','RT',4]].forEach(function(k){gd(k[0]).forEach(function(a){gd(k[1]).forEach(function(b){var d=(b.x-a.x)/k[2],m=P((a.x+b.x)/2,(a.y+b.y)/2);
      if(Math.abs(d)<a.w*.9||Math.abs(d)>a.w*2.6||Math.abs(a.y-b.y)>a.h*.3)return;
      if(!I.boxes.some(function(o){return hyp(o,m)<a.h*.6})){I.rings=I.rings.filter(function(o){return hyp(o,m)>a.h*.6});I.boxes.push({x:m.x,y:m.y,w:a.w,h:a.h,fill:''})}})})})}
  I.boxes.concat(I.rings).forEach(function(C){
    var isB=I.boxes.indexOf(C)>=0;
    if(C.w/C.h>1.9||C.h/C.w>1.7)return;
    var near=I.rings.concat(isB?I.boxes:[]).filter(function(o){return o!==C&&Math.abs(o.x-C.x)>C.w*.55&&Math.abs(o.y-C.y)<C.h*.5&&Math.abs(o.h-C.h)<C.h*.45&&Math.abs(o.w-C.w)<C.w*.6});
    // the spacing that puts a man at one and two steps on both sides
    var best=null;near.forEach(function(q){var d=Math.abs(q.x-C.x);if(d<C.w*.8||d>C.w*3.2)return;
      var hit=[-2,-1,1,2].map(function(k){var x=C.x+k*d;return near.filter(function(o){return Math.abs(o.x-x)<d*(Math.abs(k)>1?.42:.3)}).sort(function(a,b){return Math.abs(a.x-x)-Math.abs(b.x-x)})[0]||null}),n=hit.filter(Boolean).length,e=0;
      hit.forEach(function(o,i){if(o)e+=Math.abs(o.x-C.x-[-2,-1,1,2][i]*d)});
      if(n===4||n===3&&I.raster&&isB){var sc=n*10-e/d;if(!best||sc>best.sc)best={sc:sc,hit:hit,d:d,e:e}}});
    if(!best)return;
    best.hit.forEach(function(o,i){if(!o){o=best.hit[i]={x:C.x+[-2,-1,1,2][i]*best.d,y:C.y,w:near[0].w,h:near[0].h,fill:''};I.rings.push(o)}});
    // in a picture, letters with holes in them can line up too: a real line fits on the page and has a quarterback behind it
    if(I.raster&&(best.hit.some(function(o){return o.x<0||o.x>(I.w||1e9)})||!I.rings.some(function(o){return Math.abs(o.x-C.x)<best.d*2.1&&Math.abs(o.y-C.y)>C.h*.7&&Math.abs(o.y-C.y)<C.h*9})))return;
    found.push({C:C,line:best.hit,gap:(best.hit[3].x-best.hit[0].x)/4,box:isB,even:best.e});
  });
  // one center per line of five: a box beats a circle, then the most even spacing
  found.sort(function(a,b){return (b.box-a.box)||a.even-b.even});
  // offense and defense both drawn as circles: the row marked LT, LG, C, RG, RT is the offense
  found.forEach(function(f){f.ol=0;f.line.concat([f.C]).forEach(function(o){if((I.words||[]).some(function(w){return /^(LT|LG|C|RG|RT)$/.test(w.t)&&hyp(w,o)<o.h*.4}))f.ol++})});
  found.sort(function(a,b){return (b.ol>2)-(a.ol>2)});
  var keep=[];found.forEach(function(f){if(!keep.some(function(k){return Math.abs(k.C.y-f.C.y)<f.C.h*(I.raster?3:1)&&Math.abs(k.C.x-f.C.x)<f.gap*6}))keep.push(f)});
  if(keep.some(function(k){return k.box}))keep=keep.filter(function(k){return k.box});
  return keep.sort(function(a,b){return Math.abs(a.C.y-b.C.y)>a.C.h*3?a.C.y-b.C.y:a.C.x-b.C.x});
}
// Hudl draws the field to scale inside a frame: a normal card, or 70 yards of it for kicks and punts
function hudlField(I,F){
  var yd=10.262*F.s,l=F.los,like=function(p){return Math.abs(p.x0-F.x0)<2&&Math.abs(p.x1-F.x1)<2},bar=I.out.filter(function(p){return p.f&&p.h<1.2&&like(p)&&lum(p.fc)<60}).map(function(p){return p.y});
  var top=Math.max.apply(0,bar.filter(function(y){return y<l-yd}).concat([-1e9])),bot=Math.min.apply(0,bar.filter(function(y){return y>l+yd}).concat([1e9])),fl=I.out.filter(function(p){return /^l{3,4}$/.test(p.ops)&&like(p)&&p.y0<l&&p.y1>l&&Math.abs(p.h-120*yd)<yd})[0];
  if(top<-1e8||bot>1e8)return;
  // the side with the center, or else the side lined up on the ball, is the kicking team
  var n=0,box=I.boxes.filter(function(o){return like({x0:F.x0,x1:F.x1})&&Math.abs(o.y-l)<yd*3.5&&o.x>F.x0&&o.x<F.x1&&o.w<16*F.s})[0];
  I.rings.forEach(function(o){if(o.y>top&&o.y<bot&&Math.abs(o.y-l)<yd*2.2&&o.x>F.x0&&o.x<F.x1)n+=o.y>l?1:-1});
  var full=(bot-top)/yd>45,near=0;if(full){ // most of the field is in front of the kicking team, and some coaches line it up on the wrong side of the ball
    F.up=bot-l<l-top;I.rings.concat(I.boxes).forEach(function(o){if(o.x>F.x0&&o.x<F.x1&&Math.abs(o.y-l)<yd*1.6)near+=(o.y>l)===F.up?1:-1});F.off=near<-3?-2.2*yd:null;if(!F.up)F.view='off'}
  else if(box?box.y<l:n<=-3){F.up=false;F.view='off'}
  if(fl){F.ball=Math.round(F.up?(fl.y1-10*yd-l)/yd:(l-fl.y0-10*yd)/yd);F.ball=Math.max(1,Math.min(99,F.ball))}
  F.y0=top;F.y1=bot;var base=F.up?365:225;
  if(full){
    F.full=1;var px=490/75,mid=l+((top+bot)/2-l),at=265-(mid-l)/yd*px;F.Y=function(y){return at+(y-l)/yd*px};F.at=r1((F.up?1:-1)*(at-base));
  }else F.Y=function(y){return base+(y-l)*YPX/yd};
}
function findPlays(I){
  var F=[];
  if(I.los.length){ // Hudl: a blue line of scrimmage on a field that is exactly to scale
    I.los.sort(function(a,b){return Math.abs(a.y-b.y)>5?a.y-b.y:a.x0-b.x0}).forEach(function(l){
      var s=l.w/547.1;hudlField(I,F[F.push({hudl:1,x0:l.x0,x1:l.x1,y0:l.y-186*s,y1:l.y+104*s,sz:12.3*s,s:s,los:l.y,up:true,view:'def',multi:I.los.length>1,
        X:function(x){return LX+(x-l.x0)*(FW-2*LX)/l.w},Y:function(y){return 365+(y-l.y)*YPX/(10.262*s)}})-1]);
    });
    return F;
  }
  var Z=findLines(I);
  Z.forEach(function(z){
    var c=z.C,x0=0,x1=I.w,y0=0,y1=I.h;
    Z.forEach(function(o){if(o===z)return;
      if(Math.abs(o.C.y-c.y)<Math.abs(o.C.x-c.x)*.8){if(o.C.x<c.x)x0=Math.max(x0,(o.C.x+c.x)/2);else x1=Math.min(x1,(o.C.x+c.x)/2)}
      else if(o.C.y<c.y)y0=Math.max(y0,(o.C.y+c.y)/2);else y1=Math.min(y1,(o.C.y+c.y)/2)});
    var f={z:z,x0:x0,x1:x1,y0:y0,y1:y1,sz:c.h,multi:Z.length>1};
    // several plays to a page: stop at the edges of this play's cell. Evenly spaced lines are a field, not a cell
    if(I.div&&!I.raster){
      var hv=I.div.filter(function(d){return d.h&&d.dk&&d.a<c.x-z.gap*3&&d.b>c.x+z.gap*3&&d.at>y0-c.h*14&&d.at<y1+c.h*14}),grid=hv.filter(function(d){return !d.box&&hv.some(function(e){var k=e.at-d.at;return k>c.h*.8&&k<c.h*6&&hv.some(function(g){return Math.abs(g.at-e.at-k)<c.h*.12})||k<-c.h*.8&&k>-c.h*6&&hv.some(function(g){return Math.abs(g.at-e.at-k)<c.h*.12})||k&&hv.some(function(g){return Math.abs(g.at-d.at+k)<c.h*.12&&Math.abs(k)>c.h*.8&&Math.abs(k)<c.h*6})})});
      hv=hv.filter(function(d){return grid.indexOf(d)<0});
      var side=function(L,k,lo,hi,mine,gapA,gapB){var up=[],dn=[],oth=Z.filter(function(o){return o!==z}).map(function(o){return o.C[k]});
        L.forEach(function(d){if(d.at<mine-gapA)up.push(d.at);if(d.at>mine+gapB)dn.push(d.at)});
        var a=up.length?Math.max.apply(0,up):null,b=dn.length?Math.min.apply(0,dn):null;
        return [a!==null&&(a>lo||oth.some(function(o){return o<a-c.h}))?a:lo,b!==null&&(b<hi||oth.some(function(o){return o>b+c.h}))?b:hi]};
      var sy=side(hv,'y',y0,y1,c.y,c.h*3,c.h*3),sx=side(I.div.filter(function(d){return !d.h&&d.a<c.y-c.h*2&&d.b>c.y+c.h}),'x',x0,x1,c.x,z.gap*3,z.gap*3);
      if(Z.length>1){if(sy[0]!==y0)f.top=sy[0];f.y0=sy[0];f.y1=sy[1]}f.x0=sx[0];f.x1=sx[1];
    }
    // text panels under the drawing (front and coverage notes) are not part of the field
    f.notes=I.panels.filter(function(p){return p.w>I.w*.3&&p.h>I.h*.18&&p.y0>c.y&&p.x0>x0-5&&p.x1<x1+5&&!(c.x>p.x0&&c.x<p.x1&&c.y>p.y0)&&!Z.some(function(o){return o.C.x>p.x0&&o.C.x<p.x1&&o.C.y>p.y0&&o.C.y<p.y1})&&I.words.filter(function(w){return w.x>p.x0&&w.x<p.x1&&w.y>p.y0&&w.y<p.y1}).length>2}).sort(function(a,b){return a.x0-b.x0});
    if(f.notes.length)f.y1=Math.min(f.y1,Math.min.apply(0,f.notes.map(function(p){return p.y0})));
    // which way the offense faces: the quarterback is behind the center
    var wd=I.words,q=0;
    I.rings.forEach(function(o){if(o.y<f.y0||o.y>f.y1||Math.abs(o.x-c.x)>z.gap*2.4||Math.abs(o.y-c.y)<c.h*.8||Math.abs(o.y-c.y)>c.h*9)return;
      var w=wd.filter(function(w){return hyp(w,o)<o.h*.45})[0],v=w&&/^(Q|QB|1)$/.test(w.t)?60:w&&/^[ETNSCMW$]$/.test(w.t)&&!(I.raster&&w.t==='C'&&Math.abs(o.x-c.x)<c.w*.5)?-1.2:w&&I.raster&&/^[DOC]$/.test(w.t)&&Math.abs(o.x-c.x)<c.w*.5?4:w&&/^(RB|HB|TB|FB|B|A|F|H)$/.test(w.t)?1.5:1;if(Math.abs(o.x-c.x)<c.w*.5)v+=.6;q+=(o.y>c.y?1:-1)*v});
    wd.forEach(function(w){if(w.y<f.y0||w.y>f.y1||w.x<x0||w.x>x1)return;if(/^(Q|QB)$/.test(w.t)&&Math.abs(w.x-c.x)<z.gap*2)q+=(w.y>c.y?1:-1)*20;if(/^[MNTEW$]$/.test(w.t)&&Math.abs(w.y-c.y)>c.h*.6&&Math.abs(w.x-c.x)<z.gap*5)q-=(w.y>c.y?1:-1)*1.2});
    f.up=q>=0;f.view=f.up?'def':'off';
    F.push(f);
  });
  return F;
}
// The players and lines of one play, then the map from the page to the card
function gather(I,F){
  var u=F.sz,inF=function(o){return o.x>F.x0-2&&o.x<F.x1+2&&o.y>F.y0&&o.y<F.y1},used=[],M=[],cy=F.hudl?F.los+10.3*F.s:F.z.C.y,dir=F.up?1:-1;
  var big=function(o){return o.h<u*1.9&&o.h>u*.5&&o.w<u*2.4};
  var W=I.words.filter(function(w){return inF(w)&&!(F.hudl&&w.sz>14*F.s)});
  var men=I.rings.concat(I.boxes);
  if(I.raster&&F.z){var ln=F.z.line.concat([F.z.C]);men=ln.concat(men.filter(function(o){return ln.indexOf(o)<0&&!ln.some(function(l){return hyp(l,o)<u*.8})}))} // a false circle where blocks cross the line
  men.forEach(function(o){
    if(!inF(o)||!big(o))return;
    if(I.rings.concat(I.boxes).some(function(q){return q!==o&&q.w*q.h>o.w*o.h*1.3&&Math.abs(q.x-o.x)<q.w*.5&&Math.abs(q.y-o.y)<q.h*.5&&big(q)}))return; // the shaded half of a lineman
    var w=W.filter(function(w){return used.indexOf(w)<0&&Math.abs(w.x-o.x)<o.w*.42&&Math.abs(w.y-o.y)<o.h*.42}).sort(function(a,b){return hyp(a,o)-hyp(b,o)})[0];
    if(w&&w.t.length>3)w=null;
    if(I.raster&&!w&&I.boxes.indexOf(o)>=0&&F.z&&F.z.C!==o&&F.z.line.indexOf(o)<0)return; // a small box with a read number in it
    if(!w&&!I.raster&&!F.hudl&&I.boxes.indexOf(o)>=0&&F.z.C!==o&&F.z.line.indexOf(o)<0&&(Math.max(o.w/o.h,o.h/o.w)>1.3||Math.abs(o.h-u)>u*.25))return; // the inside of a yard number
    if(w)used.push(w);
    M.push({x:o.x,y:o.y,t:w?w.t:'',f:o.fill&&lum(o.fill)<238&&(sat(o.fill)>40||lum(o.fill)<205)?o.fill:'',sq:I.boxes.indexOf(o)>=0,w:o.w,shade:o.shade});
  });
  var back=function(o){return F.hudl?(o.y-F.los)*dir>(F.off!=null?F.off:2*F.s):(o.y-cy)*dir>-u*.62};
  var off=M.filter(back),de=M.filter(function(o){return !back(o)}).map(function(o){o.ring=1;return o}),notes=[],bare=[];
  W.forEach(function(w){
    if(used.indexOf(w)>=0)return;
    var lone=!W.some(function(v){return v!==w&&Math.abs(v.y-w.y)<w.sz*.25&&Math.max(v.x0-w.x1,w.x0-v.x1)<w.sz*.62&&Math.max(v.x0-w.x1,w.x0-v.x1)>-w.sz});
    if(lone&&w.t.length<=2&&/^[A-Z$]+$/.test(w.t)&&!(I.raster&&w.t.length>1&&!/^(SS|FS|BS|CB|[LRBMOWSD]B|D[ET]|N[TGB]|[MWSBR]L|[LRSBFW]C|WS)$/.test(w.t)))bare.push(w);else notes.push(w);
  });
  // letters all one size are the defense; a stray letter of another size is a note
  // a two-letter note (DL over HEELS) printed like the other notes
  if(!F.hudl&&!I.raster)bare=bare.filter(function(w){if(w.t.length<2||/^(SS|FS|BS|CB|[LRBMOWSN]B|D[ET]|N[TG]|[MWSB]L|[LRSBFW]C|WS)$/.test(w.t)||notes.filter(function(n){return n.t.length>2&&n.col===w.col&&Math.abs(n.sz-w.sz)<w.sz*.12}).length<2)return true;notes.push(w);return false});
  // Hudl: a two-letter name (AJ, DT) typed the same size as the other names is a name, not a man
  if(F.hudl&&de.length>4&&notes.filter(function(w){return w.t.length>2}).length>2){var ns=med(notes.filter(function(w){return w.t.length>2}).map(function(w){return w.sz}));bare=bare.filter(function(w){if(Math.abs(w.sz-ns)>ns*.05)return true;notes.push(w);return false})}
  var front=bare.filter(function(w){return !back(w)});
  if(!F.hudl&&front.length){var cnt={},ms=0;front.forEach(function(w){var k=Math.round(w.sz);cnt[k]=(cnt[k]||0)+1;if(!ms||cnt[k]>cnt[ms])ms=k});front=front.filter(function(w){if(Math.abs(w.sz-ms)<=ms*.22)return true;notes.push(w);return false})}
  front.forEach(function(w){de.push({x:w.x,y:w.y,t:w.t,f:w.col,x0:w.x0,x1:w.x1,sz:w.sz,bare:1})});
  bare.filter(back).sort(function(a,b){return Math.abs(b.sz-u)-Math.abs(a.sz-u)}).forEach(function(w){if(off.length<11&&!F.hudl&&off.length>4)off.push({x:w.x,y:w.y,t:w.t,f:'',w:w.sz,let:1});else notes.push(w)});
  var segs=dressLines(I,F),signs=[];
  if(!I.raster&&!F.hudl)notes=notes.filter(function(w){
    if(!/^(FIELD|BOUNDARY)$/i.test(w.t))return true;
    var a=segs.filter(function(s){return s.p.length===2&&Math.abs(s.p[0].y-s.p[1].y)<u*.3&&Math.abs(s.p[0].y-w.y)<w.sz&&Math.min(Math.abs(s.p[0].x-w.x),Math.abs(s.p[1].x-w.x))<w.sz*5})[0];
    signs.push({t:w.t.toUpperCase(),x:w.x,y:w.y,left:a?(a.p[0].x+a.p[1].x)/2<w.x:false,on:!!a});if(a)segs=segs.filter(function(s){return s!==a});return !a});
  if(I.raster)segs=segs.filter(function(s){ // letters, numbers and small boxes that were traced as lines
    var xs=s.p.map(function(p){return p.x}),ys=s.p.map(function(p){return p.y}),w=Math.max.apply(0,xs)-Math.min.apply(0,xs),h=Math.max.apply(0,ys)-Math.min.apply(0,ys),L=0;for(var i=1;i<s.p.length;i++)L+=hyp(s.p[i],s.p[i-1]);
    var by=M.concat(de).some(function(o){return hyp(o,s.p[0])<u*1.05||hyp(o,s.p[s.p.length-1])<u*1.05});
    if(Math.max(w,h)<u*1.7&&L>Math.hypot(w,h)*1.75)return false;return by||Math.max(w,h)>u*1.05});
  if(F.full)segs=segs.filter(function(s){var a=1e9,b=-1e9,c=1e9,d=-1e9;s.p.forEach(function(p){var y=Math.max(F.y0,Math.min(F.y1,p.y));a=Math.min(a,y);b=Math.max(b,y);c=Math.min(c,p.x);d=Math.max(d,p.x)});return b-a>u*.8||d-c>u*.8&&b>F.y0+1&&a<F.y1-1}); // the tail of a line that belongs outside the frame
  if(!F.hudl)mapFit(I,F,off,de,segs,notes);
  if(I.raster&&F.keep){segs=segs.filter(function(s){return F.keep(s.p[0])&&F.keep(s.p[s.p.length-1])});off=off.filter(F.keep);var yt=Math.min.apply(0,I.long.map(function(l){return l.y}));de=de.filter(function(o){return F.keep(o)&&!(o.ring&&!o.t&&o.y<yt)})} // an O in the title is not a man
  return {off:off,de:de,segs:segs,notes:notes,signs:signs};
}
function mapFit(I,F,off,de,segs,notes){
  var z=F.z,c=z.C,g=z.gap,row=F.up?377:213;
  // a grid of yard lines gives the real scale; Hudl and Juice Box pictures both have one
  var ys=[];I.long.forEach(function(l){if(l.y>F.y0&&l.y<F.y1&&l.x0<c.x&&l.x1>c.x&&!ys.some(function(y){return Math.abs(y-l.y)<g*.2}))ys.push(l.y)});ys.sort(function(a,b){return a-b});
  var d=[];for(var i=1;i<ys.length;i++)d.push(ys[i]-ys[i-1]);var md=med(d),ok=d.filter(function(v){return Math.abs(v-md)<md*.06}).length;
  if(ok>=2&&g/(md/5)>1.2&&g/(md/5)<3.4){
    var yd=md/5,L=I.long.filter(function(l){return l.y>F.y0&&l.y<F.y1&&l.x0<c.x&&l.x1>c.x}),lx0=Math.min.apply(0,L.map(function(l){return l.x0})),lx1=Math.max.apply(0,L.map(function(l){return l.x1})),wide=(lx1-lx0)/yd;
    if(I.raster?wide>46&&wide<58:wide>40&&wide<76){F.X=function(x){return LX+(x-lx0)*(FW-2*LX)/(lx1-lx0)};F.Y=function(y){return row+(y-c.y)/yd*YPX};F.grid=1;var g0=Math.min.apply(0,ys)-yd*2,g1=Math.max.apply(0,ys)+yd*5.4;F.keep=function(p){return p.y>g0&&p.y<g1&&p.x>lx0-yd&&p.x<lx1+yd};return}
  }
  var far=Math.max.apply(0,off.concat(de).map(function(o){return Math.abs(o.x-c.x)}).concat([g*3])),kx=27/g,edge=2.87*g;
  var up=F.up?-1:1,deep=1,rt=1,bk=1;
  de.forEach(function(o){deep=Math.max(deep,(o.y-c.y)*up)});off.forEach(function(o){bk=Math.max(bk,-(o.y-c.y)*up)});
  if(!I.raster){ // a table or a rule under the drawing is not part of the play
    for(var i2=segs.length-1;i2>=0;i2--){var dn=segs[i2].p.map(function(p){return -(p.y-c.y)*up});if(Math.min.apply(0,dn)>bk+c.h*4||Math.max.apply(0,dn)>bk+c.h*8)segs.splice(i2,1)}
    for(i2=(notes||[]).length-1;i2>=0;i2--)if(-(notes[i2].y-c.y)*up>bk+c.h*6)notes.splice(i2,1);
    var bn=bk;(notes||[]).forEach(function(w){var v=-(w.y-c.y)*up;if(v>bk&&v<bk+c.h*3.2)bn=Math.max(bn,v)});bk=Math.max(bk,bn*.95);
    var b0=bk+c.h*5;segs.forEach(function(s){s.p.forEach(function(p){bk=Math.max(bk,Math.min(b0,-(p.y-c.y)*up))})})}
  // routes and words count too: whatever is widest has to land on the card
  var ext=far;segs.forEach(function(s){s.p.forEach(function(p){ext=Math.max(ext,Math.abs(p.x-c.x))})});if(!I.raster)(notes||[]).forEach(function(w){if(w.y>F.y0&&w.y<F.y1)ext=Math.max(ext,Math.abs(w.x-c.x))});
  var lim=ext>far*1.04?322:300;if(ext>far)far=ext;
  if(far<g*5&&far*kx<=322){F.X=function(x){return CX+(x-c.x)*kx}} // everyone is in tight: keep the linemen's own scale
  else F.X=function(x){var v=x-c.x,a=Math.abs(v),r=a<=edge?a*kx:edge*kx+(a-edge)*(lim-edge*kx)/Math.max(1,far-edge);return CX+(v<0?-r:r)};
  segs.forEach(function(s){s.p.forEach(function(p){rt=Math.max(rt,(p.y-c.y)*up)})});
  var ky=Math.min(1.35*kx,190/deep,300/rt,125/bk);
  F.Y=function(y){return row+(y-c.y)*ky};
}

/* ---------- 3. The card ---------- */
var STD={QB:'Q',LT:'',LG:'',RG:'',RT:'',C:''};
function toCard(I,F,G,shade){
  var defView=F.view==='def',cx=function(v){return r1(Math.max(4,Math.min(FW-4,F.X(v))))},cyy=function(v){return r1(Math.max(14,Math.min(576,F.Y(v))))},Q=function(p){return {x:cx(p.x),y:cyy(p.y)}};
  var c={fk:'doubR',dfk:G.de.length?'43over':'none',hash:'M',fieldType:'hs',ballOn:20,play:'',opos:{},dpos:{},pcMode:{},cl:{_pc:{},_dc:{}},asgn:{},routePts:{},routeCurves:{},routeStyle:{},routeSegStyle:{},hideP:{},olShade:{},oShape:'circle',oStyle:'white',xOff:{},xDef:{},rpFlipped:!defView,view:F.view,lastView:F.view};
  if(!F.hudl&&!F.grid)c.fieldType='blank';
  if(F.ball){c.ballOn=F.ball;c.fieldZone=F.ball>=95?'gl':F.ball>=80?'rz':F.ball<=10?'bu':'mid'}
  if(F.full){c.fieldType='full';c.fullYds=75;c.tall=1;if(F.at)c.fullAt=F.at}
  var K={},mk={},off=G.off.slice(),u=F.sz,cen=null;
  if(F.hudl){off.forEach(function(o){if(o.sq&&(!cen||Math.abs(o.y-F.los)<Math.abs(cen.y-F.los)))cen=o})}
  else cen=off.filter(function(o){return hyp(o,F.z.C)<1})[0]||null;
  if(I.raster&&F.z)F.z.line.concat([F.z.C]).forEach(function(l,i){off.forEach(function(o){if(hyp(o,l)<1&&!(i<4&&o.t===['LT','LG','RG','RT'][i]))o.t=''})});
  var row=[];
  if(cen){
    K.C=cen;row=off.filter(function(o){return o!==cen&&Math.abs(o.y-cen.y)<u*.3}).sort(function(a,b){return Math.abs(a.x-cen.x)-Math.abs(b.x-cen.x)});
    if(F.z){F.z.line.forEach(function(l,i){var o=off.filter(function(o){return hyp(o,l)<1})[0];if(o)K[['LT','LG','RG','RT'][i]]=o})}
    else{
      var lt=row.filter(function(o){return o.x<cen.x&&(!o.t||/^L[GT]$/.test(o.t))}),rt=row.filter(function(o){return o.x>cen.x&&(!o.t||/^R[GT]$/.test(o.t))});
      ['LG','LT'].forEach(function(k,i){if(lt[i])K[k]=lt[i]});['RG','RT'].forEach(function(k,i){if(rt[i])K[k]=rt[i]});
    }
  }
  var have=function(o){return Object.keys(K).some(function(k){return K[k]===o})},rest=off.filter(function(o){return !have(o)}),take=function(k,o){K[k]=o;rest.splice(rest.indexOf(o),1)};
  var qb=rest.filter(function(o){return /^(Q|QB)$/.test(o.t)})[0];
  if(!qb&&cen)qb=rest.filter(function(o){return Math.abs(o.x-cen.x)<u*1.1&&Math.abs(o.y-cen.y)>u*.7}).sort(function(a,b){return Math.abs(a.y-cen.y)-Math.abs(b.y-cen.y)})[0];
  if(qb&&I.raster&&/^[DOGC]$/.test(qb.t))qb.t='Q';
  if(qb)take('QB',qb);
  ['X','H','Y','Z','RB'].forEach(function(k){var o=rest.filter(function(o){return o.t===k})[0];if(o)take(k,o)});
  if(cen)rest.sort(function(a,b){return Math.abs(a.x-cen.x)-3*Math.abs(a.y-cen.y)-Math.abs(b.x-cen.x)+3*Math.abs(b.y-cen.y)});
  ['RB','X','H','Y','Z'].concat(F.full&&!cen?[]:['LT','LG','RG','RT','QB','C']).forEach(function(k){if(!K[k]&&rest.length)take(k,rest[0])});
  Object.keys(K).forEach(function(k){var o=K[k];c.opos[k]=Q(o);mk[k]=o;if(o.t&&o.t!==(k in STD?STD[k]:k))c.cl[k]=o.t;else if(!o.t&&F.hudl&&/^(QB|RB|X|H|Y|Z)$/.test(k))c.cl[k]=' ';if(o.f){c.cl._pc[k]=o.f;c.pcMode[k]='white'}});
  if(['LT','LG','RG','RT'].some(function(k){return K[k]&&K[k].t}))c.olLetters=true;
  ['QB','RB','X','H','Y','Z','C','LT','LG','RG','RT'].forEach(function(k){if(!K[k])c.hideP['o_'+k]=1});
  rest.forEach(function(o,i){var k='x'+(i+1),q=Q(o);c.xOff[k]={x:q.x,y:q.y,l:o.t||' ',side:'wr'};mk[k]=o;if(o.f){c.cl._pc[k]=o.f;c.pcMode[k]='white'}});
  if(shade&&F.z)['LT','LG','C','RG','RT'].forEach(function(k){if(K[k]&&!K[k].t){var s=shade(K[k],u);if(s)c.olShade[k]=s}});
  // defense
  // drawn the way the page has them: in circles, as X's, or as plain letters
  var rg=G.de.filter(function(o){return o.ring}).length,xs=G.de.filter(function(o){return o.t==='X'}).length,circ=rg>G.de.length/2;
  if(xs>3&&xs>G.de.length*.6)c.dShape='x';else if(circ)c.dShape='circle';var blank=circ?' ':'O',tint=function(f){return f&&(circ||sat(f)>40)};
  var DK=['E1','N','T','E2','W','M','S','CB1','CB2','BS','FS'],NM={E1:'E',E2:'E',CB1:'C',CB2:'C',S:'$'},D=G.de.slice().sort(function(a,b){return a.x-b.x}),dm={};
  DK.forEach(function(k){var i=D.findIndex(function(o){return o.t===(NM[k]||k)});if(i>=0){dm[k]=D[i];D.splice(i,1)}});
  DK.forEach(function(k){if(!dm[k]&&D.length){dm[k]=D.shift();c.cl[k]=dm[k].t||blank}});
  Object.keys(dm).forEach(function(k){c.dpos[k]=Q(dm[k]);mk['d|'+k]=dm[k];var f=dm[k].f;if(tint(f))c.cl._dc[k]=f});
  if(G.de.length)DK.forEach(function(k){if(!dm[k])c.hideP['d_'+k]=1});
  D.forEach(function(o,i){var k='y'+(i+1),q=Q(o);c.xDef[k]={x:q.x,y:q.y,l:o.t||blank,side:'lb'};mk['d|'+k]=o;if(tint(o.f))c.cl._dc[k]=o.f});
  // each line belongs to the player it starts on; a line that starts where another one stopped carries on from it
  var who=function(p){var b=[1e9,null];Object.keys(mk).forEach(function(k){var o=mk[k],d=o.bare?hyp(P(Math.min(Math.max(p.x,o.x0),o.x1),Math.min(Math.max(p.y,o.y-o.sz*.36),o.y+o.sz*.36)),p):Math.max(0,hyp(o,p)-(o.w||u)*.5);if(d<b[0])b=[d,k]});return b};
  var S=G.segs,near=u*(I.raster?.75:.32),reach=F.hudl?u*.28:I.raster?u*.8:Math.max(u*.6,F.z.gap*.8);
  if(!F.hudl&&!I.raster){ // pieces of one line drawn separately
    var ch=true;while(ch){ch=false;for(var i=0;i<S.length&&!ch;i++)for(var j=0;j<S.length&&!ch;j++){if(i===j)continue;var A0=S[i],B0=S[j];if(A0.bar||B0.bar)continue;[A0,flip(A0)].forEach(function(a){[B0,flip(B0)].forEach(function(b){
      if(ch||a.end!=='none'||b.start!=='none'||hyp(a.p[a.p.length-1],b.p[0])>u*.11||a.c!==b.c||a.st[a.st.length-1]!==b.st[0])return;if(who(b.p[0])[0]<u*.05)return;
      var n={p:a.p.concat(b.p.slice(1)),t:a.t.concat(b.t),st:a.st.concat(b.st),end:b.end,start:a.start,c:a.c,tip:b.tip};S=S.filter(function(_,q){return q!==i&&q!==j});S.push(n);ch=true})})}}
  }
  S=S.map(function(s){if(s.end==='none'&&s.start!=='none')return flip(s);if(!F.hudl&&s.end==='none'){var a=who(s.p[0])[0],b=who(s.p[s.p.length-1])[0];if(b<a)return flip(s)}return s});
  S.forEach(function(s){s.w=who(s.p[0])});
  var root=S.filter(function(s){return s.w[0]<reach&&!s.bar}),loose=S.filter(function(s){return s.w[0]>=reach||s.bar}),go=true;
  while(go){go=false;root.forEach(function(s){if(s.end!=='none')return;var e=s.p[s.p.length-1],n=loose.filter(function(h){return !h.bar&&hyp(h.p[0],e)<u*.21&&(!I.raster||h.c===s.c)})[0];if(!n)return;s.p=s.p.concat(n.p.slice(1));s.t=s.t.concat(n.t);s.st=s.st.concat(n.st);s.end=n.end;s.tip=n.tip;loose.splice(loose.indexOf(n),1);go=true})}
  var len=function(s){var L=0;for(var i=1;i<s.p.length;i++)L+=hyp(s.p[i],s.p[i-1]);return L},n=0;
  root.sort(function(a,b){return len(b)-len(a)}).forEach(function(s){
    var k=s.w[1],kk=k.replace('d|','');if(c.asgn[kk]){loose.push(s);return}
    if(s.end==='arrow'&&s.tip){var tp=s.tip(s.p[s.p.length-1]);if(tp){var pv=s.p[s.p.length-2],bst=s.p[s.p.length-1];tp.forEach(function(q){if(hyp(q,pv)>hyp(bst,pv))bst=q});s.p[s.p.length-1]=bst}}
    var q=s.p.map(Q),t=s.t.map(function(v){return v?Q(v):null}),s0=q[0];q[0]=Object.assign({},Q(mk[k]));
    if(t[0])t[0]={x:t[0].x+(q[0].x-s0.x)*.5,y:t[0].y+(q[0].y-s0.y)*.5};
    if(I.raster&&s.end==='none'&&/^(LT|LG|C|RG|RT)$/.test(k)&&len(s)<u*3.4)s.end='block'; // the short bar at the end of a lineman's block is often lost in a picture
    c.asgn[kk]='custom';c.routePts[kk]=q;c.routeCurves[kk]={};t.forEach(function(v,i){if(v)c.routeCurves[kk][i]=bow(q[i],q[i+1],v)});
    var same=s.st.every(function(x){return x===s.st[0]});c.routeStyle[kk]={style:same?s.st[0]:'solid',end:s.end};
    if(!same){c.routeSegStyle[kk]={};s.st.forEach(function(x,i){if(x!=='solid')c.routeSegStyle[kk][i]=x})}
    if(s.c!=='#000000'&&(sat(s.c)>40))c.routeStyle[kk].color=s.c;
    n++;
  });
  // a second line on a player, or one that starts on nobody, is kept as a drawn line
  var free=loose.filter(function(s){return len(s)>u*.35}).map(function(s){
    var pts=[Q(s.p[0])];s.t.forEach(function(t,i){if(t)pts.push(Q(t));pts.push(Q(s.p[i+1]))});
    if(!s.bar)[[0,1],[pts.length-1,pts.length-2]].forEach(function(z){var a=pts[z[0]],b=pts[z[1]],rx=F.full?14:11,ry=F.full?8:11;Object.keys(mk).some(function(k){if(mk[k].bare||k.indexOf('d|')===0)return false;var m=Q(mk[k]),d=Math.hypot((a.x-m.x)/rx,(a.y-m.y)/ry);if(d>=1)return false;
      var vx=b.x-m.x,vy=b.y-m.y,L=Math.hypot(vx/rx,vy/ry);if(L>1.3)pts[z[0]]={x:r1(m.x+vx/L),y:r1(m.y+vy/L)};return true})}); // not over the letter in his circle
    var cur=s.t.some(Boolean),e={arrow:'arrow',block:'block',dot:'',none:''}[s.end],l={pts:pts,color:sat(s.c)>40?s.c:'#000000',width:2.5,style:cur?'curved'+e:(e||'straight')};
    if(s.st.indexOf('dashed')>=0)l.dashed=true;if(s.st.indexOf('zig')>=0){l.motion='zig';l.mfrac=1}
    return l});
  c[defView?'lines':'linesOff']=free;
  // both layouts are filled, so switching between offense and defense view keeps every player where he was drawn
  var oth=function(o){var r={};Object.keys(o).forEach(function(k){r[k]=Object.assign({},o[k],{y:r1(590-o[k].y)})});return r};
  c.oposOff=defView?oth(c.opos):c.opos;c.dposOff=defView?oth(c.dpos):c.dpos;if(!defView){c.opos=oth(c.oposOff);c.dpos=oth(c.dposOff);c.xOff=oth(c.xOff);c.xDef=oth(c.xDef)}
  if(!G.de.length){delete c.dpos;delete c.dposOff}
  // words on the field
  var tb=[];
  // on a long field the men are drawn larger than on the page, so a name under or over one is moved clear of him
  var clear=function(q){if(!F.full)return q;var B=null;G.off.concat(G.de).forEach(function(o){var m=Q(o),dx=Math.abs(m.x-q.x),dy=Math.abs(q.y-m.y);if(dx<17&&dy<17&&(!B||dy<Math.abs(q.y-B.y)))B=m});if(B){var ny=B.y+(q.y>=B.y?1:-1)*13;if(!G.off.concat(G.de).some(function(o){var m=Q(o);return Math.abs(m.x-q.x)<17&&Math.abs(m.y-ny)<9}))q.y=ny}return q};
  textRows(G.notes,F.full?.5:0).slice(0,F.full?40:24).forEach(function(r){var t=r.t;if(t.length<2&&!/[A-Z0-9]/i.test(t))return;var q=clear(Q(P((r.x0+r.x1)/2,r.y))),hw=Math.min(340,t.slice(0,140).length*Math.max(8,Math.min(13,Math.round(r.sz/u*20*.62)))*.32+6);if(!F.full&&(q.y>(defView?512:576)||F.Y(r.y)<(defView?14:70)))return;q.x=r1(Math.max(hw,Math.min(FW-hw,q.x)));tb.push({x:q.x,y:r1(q.y+3),text:t.slice(0,140),size:Math.max(8,Math.min(13,Math.round(r.sz/u*20*.62))),color:lum(r.col)>225?'#222222':r.col})});
  G.signs.forEach(function(s){if(s.on){var q=Q(s);tb.push({x:Math.max(70,Math.min(650,q.x)),y:q.y,text:s.t,size:14,kind:'field',dir:s.left?180:0})}});
  c[defView?'textBoxes':'textBoxesOff']=tb;
  return {card:c,off:off.length,def:G.de.length,lines:S.length,onPlayer:n,free:free.length};
}
function bow(a,b,t){var vx=b.x-a.x,vy=b.y-a.y,L=Math.hypot(vx,vy)||1,ox=t.x-(a.x+b.x)/2,oy=t.y-(a.y+b.y)/2;return {a:(ox*vx+oy*vy)/L/L,b:(-ox*vy+oy*vx)/L/L}}
function textRows(W,gap){
  var R=[];W.slice().sort(function(a,b){return Math.abs(a.y-b.y)>a.sz*.4?a.y-b.y:a.x0-b.x0}).forEach(function(w){
    var r=R.filter(function(r){return Math.abs(r.y-w.y)<w.sz*.35&&w.x0-r.x1<w.sz*(gap||.95)&&w.x0-r.x1>-w.sz*.3&&r.col===w.col})[0];
    if(r){r.t+=' '+w.t;r.x1=w.x1}else R.push({t:w.t,x0:w.x0,x1:w.x1,y:w.y,sz:w.sz,col:w.col})});
  return R;
}
// Play name and notes
function hudlText(I,F){
  var rows=I._rows||(I._rows=outlineRows(I.out,function(p){return p.w>24||p.h>22})),fy=F.y0,name='',notes=[];
  var hit=rows.filter(function(r){return r.y1<fy+2*F.s&&r.y0>fy-(F.multi?24:32)}).map(function(r){return r.parts.filter(function(p){return p.x1>F.x0-4&&p.x0<F.x1+6}).map(function(p){return p.t}).join(' ')}).filter(Boolean);
  name=hit.length?hit[hit.length-1].replace(/\s+/g,' ').trim():'';
  if(!name)name=textRows(I.words.filter(function(w){return w.y>fy-32*F.s&&w.y<fy&&w.x>F.x0-4&&w.x<F.x1+6})).map(function(r){return r.t}).join(' '); // a title that is real text
  if(!F.multi){var cur=null;rows.filter(function(r){return r.y0>F.y1+2}).forEach(function(r){r.parts.forEach(function(p){
    if(p.x0<F.x0+72){cur={k:p.t.trim(),t:'',y:p.y1};notes.push(cur)}else if(cur&&p.y0-cur.y<16){cur.t+=(cur.t?' ':'')+p.t.trim();cur.y=p.y1}else if(!cur){cur={k:'',t:p.t.trim(),y:p.y1};notes.push(cur)}})})}
  return {name:name,notes:notes.filter(function(n){return n.t})};
}
// Hudl puts the assignments of a tall play on the next page: rows with the player on the left, his job on the right
function hudlTable(I){
  var rule=I.out.filter(function(p){return p.f&&p.h<1&&p.w>I.w*.5&&p.x0>I.w*.12&&lum(p.fc)>180});if(rule.length<4||I.los.length||I.rings.length)return null;
  var y=Math.min.apply(0,rule.map(function(p){return p.y})),t=hudlText(I,{x0:28,x1:I.w-28,y0:y,y1:y-2,s:1});
  return t.name?{name:t.name,notes:t.notes.filter(function(n){return !/^(Printed|Install)/.test(n.k)})}:null;
}
function plainText(I,F,G){
  var out={name:'',panels:[]},u=F.sz;if(I.raster)return out;
  (F.notes||[]).slice(0,2).forEach(function(p){
    var w=I.words.filter(function(w){return w.x>p.x0&&w.x<p.x1&&w.y>p.y0&&w.y<p.y1}),R=[];
    w.sort(function(a,b){return Math.abs(a.y-b.y)>a.sz*.4?a.y-b.y:a.x0-b.x0}).forEach(function(q){var r=R[R.length-1];if(r&&Math.abs(r.y-q.y)<q.sz*.4){r.t+=' '+q.t;r.x1=q.x1}else R.push({t:q.t,y:q.y,x1:q.x1,col:q.col})});
    var body=[],prev=0;R.slice(1).forEach(function(r){var c=rgb(r.col),red=c[0]>150&&c[1]<100;if(body.length&&!red&&!/^[-\u2022]/.test(r.t)&&prev>p.x1-p.w*.18)body[body.length-1]+=' '+r.t;else body.push(r.t);prev=r.x1});
    if(R.length)out.panels.push({title:R[0].t,body:body.join('\n')});
  });
  var nb=I.panels.concat(I.boxes).filter(function(p){return p.y1===undefined||p.y1<F.z.C.y}).map(function(p){return {p:p,w:G.notes.filter(function(w){return Math.abs(w.x-p.x)<p.w/2&&Math.abs(w.y-p.y)<p.h/2})}}).filter(function(q){return q.w.length&&q.p.y-q.p.h/2<I.h*.06&&q.w.map(function(w){return w.t}).join('').length>2})[0];
  if(nb&&!F.multi){out.name=nb.w.sort(function(a,b){return Math.abs(a.y-b.y)>a.sz*.5?a.y-b.y:a.x0-b.x0}).map(function(w){return w.t}).join(' ');G.notes=G.notes.filter(function(w){return nb.w.indexOf(w)<0});return out}
  // a name in its own strip right above the drawing
  var mz=Math.max.apply(0,G.notes.map(function(w){return w.sz}).concat([0])),own=textRows(G.notes).some(function(r){return r.sz>mz*.85&&r.y<F.y0+(F.y1-F.y0)*.2&&r.t.replace(/[^A-Za-z0-9]/g,'').length>9});
  if(F.top&&!own){var st=I.div.filter(function(d){return d.h&&d.at<F.top-u*.8&&d.a<F.z.C.x&&d.b>F.z.C.x}).map(function(d){return d.at}),s0=Math.max(F.top-u*4,st.length?Math.max.apply(0,st):0),tw=I.words.filter(function(w){return w.y<F.top&&w.y>s0&&w.x>F.x0&&w.x<F.x1});
    if(tw.length&&tw.map(function(w){return w.t}).join('').length>2){out.name=tw.sort(function(a,b){return Math.abs(a.y-b.y)>a.sz*.5?a.y-b.y:a.x0-b.x0}).map(function(w){return w.t}).join(' ');return out}}
  // the play name: the largest row near the top of the play that is not on a player
  var top=textRows(G.notes).filter(function(r){return r.t.replace(/[^A-Za-z0-9]/g,'').length>2&&r.y<F.y0+(F.y1-F.y0)*(F.up?.22:.16)&&!/^(page \d+|\d+)$/i.test(r.t)}).sort(function(a,b){return Math.abs(b.sz-a.sz)>1?b.sz-a.sz:a.y-b.y})[0];
  if(top){out.name=top.t;var row=G.notes.filter(function(w){return Math.abs(w.y-top.y)<top.sz*.35});if(row.length){row.sort(function(a,b){return a.x0-b.x0});out.name=row.map(function(w){return w.t}).join(' ')}G.notes=G.notes.filter(function(w){return row.indexOf(w)<0})}
  return out;
}

/* ---------- 1b. A picture -> items ---------- */
var TPL=null;
function templates(){
  if(TPL)return TPL;TPL=[];
  ['bold 60px Arial,Helvetica,sans-serif','60px Arial,Helvetica,sans-serif'].forEach(function(f){'ABCDEFGHIJKLMNOPQRSTUVWXYZ$0123456789jqxz'.split('').forEach(function(t){
    var c=document.createElement('canvas');c.width=90;c.height=90;var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,90,90);x.fillStyle='#000';x.font=f;x.textBaseline='middle';x.textAlign='center';x.fillText(t,45,45);
    var d=x.getImageData(0,0,90,90).data,b=new Uint8Array(8100);for(var i=0;i<8100;i++)b[i]=d[i*4]<128?1:0;TPL.push(Object.assign({t:t},norm(b,90,90)))})});
  return TPL;
}
// Trim to the ink and shrink to 16x16 shares of ink
function norm(b,w,h){
  var x0=w,x1=-1,y0=h,y1=-1,x,y;for(y=0;y<h;y++)for(x=0;x<w;x++)if(b[y*w+x]){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  if(x1<0)return null;var bw=x1-x0+1,bh=y1-y0+1,N=16,v=new Float32Array(N*N),s=0,s2=0;
  for(var j=0;j<N;j++)for(var i=0;i<N;i++){var ax=x0+i*bw/N,bx=x0+(i+1)*bw/N,ay=y0+j*bh/N,by=y0+(j+1)*bh/N,a=0,n=0;for(y=Math.floor(ay);y<Math.max(Math.ceil(by),Math.floor(ay)+1);y++)for(x=Math.floor(ax);x<Math.max(Math.ceil(bx),Math.floor(ax)+1);x++){n++;if(y<h&&x<w&&b[y*w+x])a++}
    a/=n;v[j*N+i]=a;s+=a}
  var raw=v.slice();
  s/=N*N;for(i=0;i<N*N;i++){v[i]-=s;s2+=v[i]*v[i]}s2=Math.sqrt(s2)||1;for(i=0;i<N*N;i++)v[i]/=s2;
  return {v:v,raw:raw,ar:bw/bh,h:bh,w:bw};
}
function readLetter(b,w,h,set,narrow){
  var n=norm(b,w,h),best={t:'',s:0};if(!n)return best;
  templates().forEach(function(T){if(set.indexOf(T.t)<0)return;var s=0;for(var i=0;i<256;i++)s+=n.v[i]*T.v[i];s-=Math.abs(Math.log(n.ar/T.ar))*(narrow?.08:.35);if(s>best.s)best={t:T.t,s:s}});
  return best;
}
// How well a letter of height hz sits with its corner at x,y, when a line may be touching it: nearly all of the letter is inked, and little else is
var STK=null;
function stuck(x,y,hz,id,n,W,H){
  if(!STK)STK=templates().filter(function(T,i){return i<37&&'ENMWS$BDJC'.indexOf(T.t)>=0}).map(function(T){var on=0,near=new Uint8Array(256);for(var i=0;i<256;i++){on+=T.raw[i];if(T.raw[i]>.12)near[i]=1}return {t:T.t,raw:T.raw,ar:T.ar,on:on,near:near}});
  var best={t:'',s:0};
  STK.forEach(function(T){var w=hz*T.ar,hit=0,ink=0,ok=0;for(var j=0;j<16;j++){if(j===7&&hit<T.on*.3)return;for(var i=0;i<16;i++){var X=Math.round(x+(i+.5)*w/16),Y=Math.round(y+(j+.5)*hz/16),on=X>=0&&Y>=0&&X<W&&Y<H&&id[Y*W+X]===n;
      if(on){ink++;if(T.near[j*16+i])ok++;hit+=T.raw[j*16+i]}}}
    if(!ink)return;var s=Math.min(1,hit/T.on*1.04)*(ok/ink);if(T.t==='C'||T.t==='J')s-=.04;if(s>best.s)best={t:T.t,s:s}});
  return best;
}
function comps(m,w,h,diag){ // connected areas of a mask
  var id=new Int32Array(w*h),L=[],q=new Int32Array(w*h);
  for(var i=0;i<w*h;i++){if(!m[i]||id[i])continue;var n=L.length+1,a=0,b=0,c={n:n,a:0,x0:w,x1:0,y0:h,y1:0};q[b++]=i;id[i]=n;
    while(a<b){var p=q[a++],x=p%w,y=(p-x)/w;c.a++;if(x<c.x0)c.x0=x;if(x>c.x1)c.x1=x;if(y<c.y0)c.y0=y;if(y>c.y1)c.y1=y;
      for(var dy=-1;dy<2;dy++)for(var dx=-1;dx<2;dx++){if(!dx&&!dy||(!diag&&dx&&dy))continue;var X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;var r=Y*w+X;if(m[r]&&!id[r]){id[r]=n;q[b++]=r}}}
    c.w=c.x1-c.x0+1;c.h=c.y1-c.y0+1;c.x=(c.x0+c.x1)/2;c.y=(c.y0+c.y1)/2;L.push(c)}
  return {id:id,L:L};
}
function itemsFromPicture(cv,light){
  var W=cv.width,H=cv.height,N=W*H,d=cv.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data,g=new Uint8Array(N),s=new Uint8Array(N),i,x,y,hist=new Int32Array(256);
  for(i=0;i<N;i++){var r=d[i*4],gg=d[i*4+1],b=d[i*4+2];g[i]=(r*77+gg*150+b*29)>>8;s[i]=Math.max(r,gg,b)-Math.min(r,gg,b);hist[g[i]]++}
  var mid=0,acc=0;while(acc<N/2)acc+=hist[mid++];
  if(mid<100)for(i=0;i<N;i++)g[i]=255-g[i]; // white on black, or a dark field
  var paper=mid<100?255-mid:mid,I={w:W,h:H,rings:[],boxes:[],words:[],lines:[],long:[],los:[],panels:[],imgs:[],out:[],tips:[],raster:true};
  var dark=light?paper*.72:Math.min(125,paper*.55),ink=new Uint8Array(N),any=new Uint8Array(N);
  for(i=0;i<N;i++){any[i]=g[i]<paper-14||s[i]>60?1:0;ink[i]=g[i]<dark||(s[i]>75&&g[i]<paper-8)?1:0}
  var wiped=new Uint8Array(N),ink0=ink.slice();
  // yard lines: rows inked nearly all the way across. Noted for scale, then wiped where nothing crosses them
  var rowAt=[];for(y=0;y<H;y++){var c=0,x0=W,x1=0;for(x=0;x<W;x++)if(any[y*W+x]){c++;if(x<x0)x0=x;if(x>x1)x1=x}if(c>W*.62)rowAt.push([y,x0,x1])}
  for(i=0;i<rowAt.length;){var j=i;while(j+1<rowAt.length&&rowAt[j+1][0]===rowAt[j][0]+1)j++;var th=j-i+1;if(th<=Math.max(8,H*.012)){var yc=(rowAt[i][0]+rowAt[j][0])/2;I.long.push({y:yc,x0:rowAt[i][1],x1:rowAt[i][2]});
      for(x=0;x<W;x++){var ya=rowAt[i][0]-1,yb=rowAt[j][0]+1;var up=ya-2>=0&&ink[(ya-2)*W+x],dn=yb+2<H&&ink[(yb+2)*W+x];if(!(up&&dn))for(y=Math.max(0,ya);y<=Math.min(H-1,yb);y++)if(!up&&!dn||s[y*W+x]>60&&!(up||dn)||th>1&&!up&&!dn){ink[y*W+x]=0;wiped[y*W+x]=1}}}i=j+1}
  for(x=0;x<W;x++){c=0;for(y=0;y<H;y++)if(ink[y*W+x])c++;if(c>H*.5)for(y=0;y<H;y++)if(!(x>4&&ink[y*W+x-5])&&!(x<W-5&&ink[y*W+x+5]))ink[y*W+x]=0}
  // open circles and the center's box: paper shut in by a ring of ink
  var no=new Uint8Array(N);for(i=0;i<N;i++)no[i]=ink[i]?0:1;var hc=comps(no,W,H,false),cand=[],lo=Math.max(9,W*.008),hi=W*.07;
  hc.L.forEach(function(c){if(c.w<lo||c.h<lo||c.w>hi||c.h>hi||c.w/c.h>2.15||c.h/c.w>1.35||c.a/(c.w*c.h)<.42)return;
    var k=0,px=function(u,v){var n=0;for(var a=-1;a<2;a++)for(var b=-1;b<2;b++){var q=Math.round(v+b)*W+Math.round(u+a);if(hc.id[q]===c.n)n++}return n>=5},ix=c.w*.1,iy=c.h*.1;
    [[c.x0+ix,c.y0+iy],[c.x1-ix,c.y0+iy],[c.x0+ix,c.y1-iy],[c.x1-ix,c.y1-iy]].forEach(function(q){if(px(q[0],q[1]))k++});
    // a circle reaches its box in the middle of each side and stays out of the corners
    var e=0;[[c.x,c.y0+1.5],[c.x,c.y1-1.5],[c.x0+1.5,c.y],[c.x1-1.5,c.y]].forEach(function(q){if(px(q[0],q[1]))e++});
    if(!(k>=3||(k===0&&e>=3)))return;
    var th=med([[c.x0,c.y,-1,0],[c.x1,c.y,1,0],[c.x,c.y0,0,-1],[c.x,c.y1,0,1]].map(function(q){var n=0,X=Math.round(q[0]),Y=Math.round(q[1]);while(n<14){X+=q[2];Y+=q[3];if(X<0||Y<0||X>=W||Y>=H||!ink[Y*W+X])break;n++}return n}));
    if(th>Math.max(4,c.w*.2))return; // the open part of a letter on a solid colour, not a circle
    cand.push({x:c.x,y:c.y,w:c.w+2*th,h:c.h+2*th,sq:k>=3,x0:c.x0,x1:c.x1,y0:c.y0,y1:c.y1,th:th,fill:''})});
  var th0=med(cand.filter(function(o){return o.w>W*.012}).map(function(o){return o.th}))||2;
  // solid coloured circles: opened first so a route of the same colour falls away
  var sm=new Uint8Array(N);for(i=0;i<N;i++)sm[i]=(s[i]>70&&g[i]<paper-10)||g[i]<70?1:0;
  var ns=new Uint8Array(N);for(i=0;i<N;i++)ns[i]=sm[i]?0:1;var nc=comps(ns,W,H,false),inside={};nc.L.forEach(function(c){if(c.w<hi&&c.h<hi&&c.x0>0&&c.y0>0&&c.x1<W-1&&c.y1<H-1&&c.a<hi*hi*.4)inside[c.n]=1}); // the letter is part of the circle
  var sf=sm.slice();for(i=0;i<N;i++)if(inside[nc.id[i]])sf[i]=1;
  var R=Math.max(2,Math.round(W*.0028)),er=morph(morph(sf,W,H,R,0),W,H,R,1),cc=comps(er,W,H,false);
  // title bars and other big blocks of colour are not players: take them off the page
  cc.L.forEach(function(c){if(((c.w>hi*1.5||c.h>hi*1.3)&&c.a>c.w*c.h*.6||c.a>c.w*c.h*.9&&(c.w>c.h*1.75||c.w>hi*.8))&&Math.min(c.w,c.h)>W*.012)for(var y=Math.max(0,c.y0-2);y<=Math.min(H-1,c.y1+2);y++)for(var x=Math.max(0,c.x0-2);x<=Math.min(W-1,c.x1+2);x++){ink[y*W+x]=0;ink0[y*W+x]=0;c.big=1}});
  cc.L.forEach(function(c){if(c.w<lo||c.h<lo||c.w>hi*1.2||c.h>hi*1.2||c.w/c.h>2.2||c.h/c.w>1.4||c.a/(c.w*c.h)<.45)return;
    var inE=0,area=0,outE=0,raw=0;for(var ey=c.y0;ey<=c.y1;ey++)for(var ex=c.x0;ex<=c.x1;ex++){var dx=(ex-c.x)/(c.w/2),dy=(ey-c.y)/(c.h/2),on=cc.id[ey*W+ex]===c.n;if(dx*dx+dy*dy<=1.03){area++;if(on)inE++;if(sm[ey*W+ex])raw++}else if(on)outE++}
    if(inE<area*.88||outE>area*.13||raw<area*.55)return; // an arrowhead, a bar or a letter
    var cr=[],q;for(var k=0;k<60;k++){var a=k*.6,rr=.36;q=Math.round(c.y+Math.sin(a)*c.h*rr)*W+Math.round(c.x+Math.cos(a)*c.w*rr);if(sm[q]&&(s[q]>70||g[q]<70))cr.push([d[q*4],d[q*4+1],d[q*4+2]])}
    if(cr.length<14)return;var m=[0,1,2].map(function(z){return med(cr.map(function(v){return v[z]}))});
    cand=cand.filter(function(o){return hyp(o,c)>c.w*.45});
    cand.push({x:c.x,y:c.y,w:c.w+2*th0,h:c.h+2*th0,sq:false,x0:c.x0,x1:c.x1,y0:c.y0,y1:c.y1,fill:hex(m),solid:1})});
  var u=W*.022,wipe=function(x0,y0,x1,y1,ell){for(var y=Math.max(0,Math.floor(y0));y<=Math.min(H-1,y1);y++)for(var x=Math.max(0,Math.floor(x0));x<=Math.min(W-1,x1);x++){if(ell){var ex=(x-(x0+x1)/2)/((x1-x0)/2),ey=(y-(y0+y1)/2)/((y1-y0)/2);if(ex*ex+ey*ey>1)continue}ink[y*W+x]=0;wiped[y*W+x]=1}};
  // Which size is a player? The size that lines up as a center with two men on each side; if none does, the common sizes, largest first
  var wordy=[],base=cand;I.seen=base.map(function(o){return {x:o.x,y:o.y,w:o.w,h:o.h}});var five=function(C){var T={raster:true,rings:C.filter(function(o){return !o.sq}).map(function(o){return Object.assign({},o)}),boxes:C.filter(function(o){return o.sq}).map(function(o){return Object.assign({},o)})};return findLines(T).sort(function(a,b){return (b.box-a.box)||b.C.h-a.C.h})[0]};
  var opts=[],f5=five(base),add=function(h){if(h&&!opts.some(function(q){return Math.abs(q-h)<h*.15}))opts.push(h)};if(f5&&f5.C.h>W*.012)add(med(f5.line.map(function(o){return o.h})));
  base.map(function(o){return [o.h,base.filter(function(q){return Math.abs(q.h-o.h)<o.h*.18}).length]}).filter(function(q){return q[1]>3}).sort(function(a,b){return b[0]-a[0]}).forEach(function(q){if(opts.length<4)add(q[0])});
  var most=0,mode=0;base.forEach(function(o){var n=base.filter(function(q){return Math.abs(q.h-o.h)<o.h*.22}).length;if(n>most){most=n;mode=o.h}});add(mode);
  var firstTry=null;for(var oi=0,t0=Date.now();oi<opts.length*2&&!(oi&&Date.now()-t0>1500);oi++){var oz=opts[oi%opts.length],got5=pick(oz,oi>=opts.length);if(!firstTry)firstTry=[oz,got5];if(five(got5)){firstTry=[oz,got5];break}}
  cand=firstTry?firstTry[1]:[];u=firstTry?firstTry[0]:W*.022;var thk=med(cand.filter(function(o){return o.th}).map(function(o){return o.th}))||3;
  function pick(bs,full){ // full: circles sitting on a yard line count too
  var u=bs,cand=base.filter(function(o){return o.h>bs*.72&&o.h<bs*1.42});
  // a circle with a route drawn across it is not shut in any more: look for its outline at the size already known
  var round=cand.filter(function(o){return !o.sq}),thk=med(cand.filter(function(o){return o.th}).map(function(o){return o.th}))||3;
  // letters of a word are never players
  wordy=[];comps(ink,W,H,true).L.filter(function(c){return !(c.a<c.w*c.h*.2&&c.h>u*.8&&c.w>u*.8)&&c.h<u*1.6&&c.h>u*.3&&c.w<u*1.6}).sort(function(a,b){return a.x0-b.x0}).forEach(function(c){var r=wordy.filter(function(r){var e=r[r.length-1];return Math.abs(e.y1-c.y1)<Math.max(e.h,c.h)*.2&&c.x0-e.x1<Math.max(e.h,c.h)*.27&&c.x0-e.x1>-6&&Math.max(e.h,c.h)<1.5*Math.min(e.h,c.h)})[0];if(r)r.push(c);else wordy.push([c])});
  wordy=wordy.filter(function(r){return r.length>2&&cand.filter(function(o){return o.th&&Math.abs(o.h-bs)<bs*.12&&o.x>r[0].x0&&o.x<r[r.length-1].x1&&Math.abs(o.y-r[0].y)<bs*.6}).length<2}).map(function(r){return {x0:r[0].x0-2,x1:r[r.length-1].x1+2,y0:Math.min.apply(0,r.map(function(c){return c.y0}))-2,y1:Math.max.apply(0,r.map(function(c){return c.y1}))+2}});
  var inWord=function(o){return wordy.some(function(r){return o.x>r.x0&&o.x<r.x1&&o.y>r.y0&&o.y<r.y1})};
  cand=cand.filter(function(o){return o.solid||!inWord(o)});round=round.filter(function(o){return cand.indexOf(o)>=0});
  var open1=round.filter(function(o){return !o.solid}),sizes=[open1.length>1?open1:round];if(open1.length>1&&round.length-open1.length>1)sizes.push(round.filter(function(o){return o.solid}));
  var clash=function(x,y,rw,rh){return cand.some(function(o){return Math.abs(o.x-x)<rw*.62&&Math.abs(o.y-y)<rh*.62})};
  if(round.length>2)sizes.forEach(function(set){
    var rw=med(set.map(function(o){return o.w})),rh=med(set.map(function(o){return o.h})),hits=[];
    var ringOff=[];for(var q0=0;q0<40;q0++){var an=q0*Math.PI/20;ringOff.push([Math.cos(an),Math.sin(an)])}
    var fat=morph(full?ink0:ink,W,H,1,1);
    [.94,1,1.06].forEach(function(k){var off=ringOff.map(function(q){return Math.round(q[1]*(rh/2-thk/2)*k)*W+Math.round(q[0]*(rw/2-thk/2)*k)}),m=Math.ceil(Math.max(rw,rh)*.6);
      for(var y=m;y<H-m;y++)for(var x=m;x<W-m;x++){var i=y*W+x,n=0;if(!fat[i+off[0]]&&!fat[i+off[20]]&&!fat[i+off[10]])continue;for(var z=0;z<40;z++){if(fat[i+off[z]])n++;else if(z-n>6)break}if(n>=35&&hits.length<15000)hits.push({x:x,y:y,n:n+(k===1?.5:0)})}});
    (light?[[rw,rh],[rw*.9,rh],[rw,rw],[rw*.95,rh*.76],[rw,rh*.86]]:[[rw,rh],[rw*.9,rh],[rw,rw]]).forEach(function(z){if(cand.some(function(o){return o.sq&&cand.filter(function(q){return q!==o&&Math.abs(q.y-o.y)<o.h*.3&&Math.abs(q.x-o.x)<o.w*4.5}).length>1}))return;var hw=z[0]/2-thk/2,hh=z[1]/2-thk/2,off=[],m=Math.ceil(Math.max(rw,rh)*.62),bst=null;
      for(var q=-5;q<=5;q++){off.push([q/5*hw,-hh],[q/5*hw,hh]);if(Math.abs(q)<5)off.push([-hw,q/5*hh],[hw,q/5*hh])}
      off=off.map(function(q){return Math.round(q[1])*W+Math.round(q[0])});var cor=[off[0],off[1],off[off.length-2],off[off.length-1]];
      for(var y=m;y<H-m;y++)for(var x=m;x<W-m;x++){var i=y*W+x;if(!fat[i+cor[0]]||!fat[i+cor[1]]||!fat[i+cor[2]]||!fat[i+cor[3]])continue;var n=0;off.forEach(function(k){if(fat[i+k])n++});
        if(n>=off.length-1&&!clash(x,y,rw,rh)){var inn=0,tot=0;for(var v=-hh*.6;v<=hh*.6;v+=2)for(var q2=-hw*.6;q2<=hw*.6;q2+=2){tot++;if(ink[Math.round(y+v)*W+Math.round(x+q2)])inn++}if(inn>tot*.6)continue;var fl=round.concat(hits).filter(function(o){return Math.abs(o.y-y)<rh*.2&&Math.abs(o.x-x)<rw*4&&Math.abs(o.x-x)>rw*.8}).length;if(fl>1&&(!bst||n>bst.n))bst={x:x,y:y,n:n}}}
      if(bst)cand.push({x:bst.x,y:bst.y,w:z[0],h:z[1],sq:true,th:thk,x0:bst.x-hw+thk,x1:bst.x+hw-thk,y0:bst.y-hh+thk,y1:bst.y+hh-thk,fill:''})});
    if(hits.length>=15000)hits=[]; // a page of print
    hits.sort(function(a,b){return b.n-a.n});
    hits.forEach(function(h){
      if(clash(h.x,h.y,rw,rh)||inWord(h))return;
      var g0=hits.filter(function(q){return q.n>=h.n-1&&Math.abs(q.x-h.x)<=4&&Math.abs(q.y-h.y)<=4}),X=med(g0.map(function(q){return q.x})),Y=med(g0.map(function(q){return q.y}));
      var inn=0,tot=0,cr=[];for(var y=-rh*.36;y<=rh*.36;y+=1.5)for(var x=-rw*.36;x<=rw*.36;x+=1.5){if(x*x/(rw*rw)+y*y/(rh*rh)>.13)continue;var i=Math.round(Y+y)*W+Math.round(X+x);tot++;if(ink[i])inn++;if(s[i]>70)cr.push([d[i*4],d[i*4+1],d[i*4+2]])}
      var solid=cr.length>tot*.45;if(!solid&&inn>tot*.62)return;
      cand.push({x:X,y:Y,w:rw,h:rh,sq:false,th:thk,x0:X-rw/2+thk,x1:X+rw/2-thk,y0:Y-rh/2+thk,y1:Y+rh/2-thk,solid:solid,fill:solid?hex([0,1,2].map(function(z){return med(cr.map(function(v){return v[z]}))})):''})});
  });
  return cand;
  }
  var letterIn=function(o){ // the letter inside a circle
    var w=Math.round(o.x1-o.x0+1),h=Math.round(o.y1-o.y0+1),b=new Uint8Array(w*h),x,y;
    for(y=0;y<h;y++)for(x=0;x<w;x++){var q=(Math.round(o.y0)+y)*W+Math.round(o.x0)+x,ex=(x-w/2)/(w*.41),ey=(y-h/2)/(h*.41);if(ex*ex+ey*ey>1)continue;b[y*w+x]=o.solid?(s[q]<60&&(g[q]>150||g[q]<60)?1:0):(ink[q]?1:0)}
    var C=comps(b,w,h,true),L=C.L.filter(function(c){return c.h>h*.26&&c.a>h*h*.02}).sort(function(a,b){return a.x-b.x}).slice(0,2),t='',sc=0;
    L.forEach(function(c){var k=new Uint8Array(w*h);for(var i=0;i<k.length;i++)k[i]=C.id[i]===c.n?1:0;var r=readLetter(k,w,h,'ABCDEFGHJKLMNQRSTUWXYZ$');if(r.s>.5){t+=r.t;sc+=r.s}});
    return t?{t:t,s:sc/t.length}:null};
  cand.forEach(function(o){var l=letterIn(o);(o.sq?I.boxes:I.rings).push({x:o.x,y:o.y,w:o.w,h:o.h,fill:o.fill});if(l)I.words.push({t:l.t,x:o.x,y:o.y,x0:o.x-o.w*.2,x1:o.x+o.w*.2,sz:o.h*.6,col:'#222222'})});
  cand.forEach(function(o){var m=2+Math.max(o.th||0,o.solid?thk:2);wipe(o.x0-m,o.y0-m,o.x1+m,o.y1+m,!o.sq)});
  // words and sentences: three or more letter-sized marks in a row. They can't be read here, and they are not routes
  var tall=comps(ink,W,H,true).L.filter(function(c){return c.h<u*1.5&&c.w<u*4}),tc=tall.filter(function(c){return c.h>u*.16&&c.w<u*1.6}).sort(function(a,b){return a.x0-b.x0}),runs=[];
  tc.forEach(function(c){var r=runs.filter(function(r){var e=r[r.length-1];return Math.abs(e.y1-c.y1)<Math.max(e.h,c.h)*.22&&c.x0-e.x1<Math.max(e.h,c.h)*.5&&c.x0-e.x1>-3&&Math.max(e.h,c.h)<1.9*Math.min(e.h,c.h)})[0];if(r)r.push(c);else runs.push([c])});
  runs.forEach(function(r){if(r.length<3)return;var hh=Math.max.apply(0,r.map(function(c){return c.h})),grew=true;
    while(grew){grew=false;var a0=Math.min.apply(0,r.map(function(c){return c.x0})),a1=Math.max.apply(0,r.map(function(c){return c.x1})),b1=med(r.map(function(c){return c.y1}));
      tall.forEach(function(c){if(r.indexOf(c)<0&&c.h<=hh*1.35&&c.y1>b1-hh*.75&&c.y1<b1+hh*.45&&c.x0<a1+hh*.8&&c.x1>a0-hh*.8){r.push(c);grew=true}})}});
  runs.forEach(function(r){if(r.length>2)r.forEach(function(c){wipe(c.x0-1,c.y0-1,c.x1+1,c.y1+1)})});
  // letters standing alone: the defense
  var ic=comps(ink,W,H,true),T=ic.L.filter(function(c){return c.h>u*.38&&c.h<u*1.25&&c.w<u*1.3&&c.a>c.w*c.h*.16});
  var let1=[];T.forEach(function(c){var k=new Uint8Array(c.w*c.h);for(var y=0;y<c.h;y++)for(var x=0;x<c.w;x++)if(ic.id[(c.y0+y)*W+c.x0+x]===c.n)k[y*c.w+x]=1;var r=readLetter(k,c.w,c.h,'ABCDEFGHJKLMNQRSTUWXZ$');if(r.s>(r.t==='$'?.56:.66)){c.t=r.t;c.s=r.s;let1.push(c)}});
  if(let1.length){var hs=0,bn=0;let1.forEach(function(c){var n=let1.filter(function(q){return Math.abs(q.h-c.h)<=Math.max(1.5,c.h*.12)}).length;if(n>bn){bn=n;hs=c.h}});
    var small=ic.L.filter(function(c){return c.h<hs*1.7&&c.h>hs*.3&&c.w<hs*1.6});
    let1=let1.filter(function(c){return Math.abs(c.h-hs)<=Math.max(2,hs*.2)||c.t==='$'&&c.h>hs&&c.h<hs*1.45});
    let1.sort(function(a,b){return a.x-b.x}).forEach(function(c){if(c.done)return;var grp=[c],e=c;let1.forEach(function(q){if(q!==c&&!q.done&&Math.abs(q.y-c.y)<hs*.3&&q.x0-e.x1<hs*.32&&q.x0-e.x1>-2){grp.push(q);e=q}});
      var word=small.filter(function(q){return grp.indexOf(q)<0&&Math.abs(q.y1-c.y1)<hs*.6&&(Math.abs(q.x0-e.x1)<hs*.42||Math.abs(c.x0-q.x1)<hs*.42)}).length;
      grp.forEach(function(q){q.done=1});if(grp.length>2||word){grp.forEach(function(q){wipe(q.x0,q.y0,q.x1,q.y1)});return}
      var rc=[],q;for(var y=c.y0;y<=c.y1;y+=2)for(var x=c.x0;x<=c.x1;x+=2){q=y*W+x;if(ic.id[q]===c.n)rc.push([d[q*4],d[q*4+1],d[q*4+2]])}
      var m=rc.length?hex([0,1,2].map(function(z){return med(rc.map(function(v){return v[z]}))})):'#222222';if(mid<100&&sat(m)<40)m='#222222';
      I.words.push({t:grp.map(function(q){return q.t}).join(''),x:(c.x0+e.x1)/2,y:c.y,x0:c.x0,x1:e.x1,sz:hs/.72,col:m,seen:1});
      grp.forEach(function(q){wipe(q.x0,q.y0,q.x1,q.y1)})})}
  // a letter with a line touching it: slide a letter-sized window along the mark
  var hs1=med(I.words.filter(function(w){return w.seen}).map(function(w){return w.sz*.72}))||(T.length>3?med(T.map(function(c){return c.h})):0);
  var hs2=med(T.filter(function(c){return c.h>u*.42}).map(function(c){return c.h}));var sn=I.words.filter(function(w){return w.seen}).length;if(sn&&sn<11)[hs1,hs2].forEach(function(hsz,hi){if(hsz>6&&!(hi&&Math.abs(hs1-hs2)<hs1*.15)){var lc=comps(ink,W,H,true),wn=0;lc.L.forEach(function(c){
    if(c.h<hsz*.9||c.w<hsz*.6||Math.max(c.w,c.h)<hsz*1.02||c.w*c.h>N*.12)return;var bst=[];
    var wh=Math.round(hsz)+1,ww=Math.round(hsz*1.25),st=Math.max(1,Math.round(hsz/9));
    for(var y=c.y0-1;y<=c.y1-wh+2;y+=st)for(var x=c.x0-1;x<=c.x1-hsz*.5;x+=st){if(++wn>24000)return;
      var r=stuck(x,y,hsz,lc.id,c.n,W,H);if(r.s>.76)bst.push({x:x,y:y,t:r.t,s:r.s})}
    bst.sort(function(a,b){return b.s-a.s});var got=[];bst.forEach(function(q){if(got.length<3&&!got.some(function(g){return Math.abs(g.x-q.x)<hsz*1.2&&Math.abs(g.y-q.y)<hsz*1.2}))got.push(q)});
    got.forEach(function(q){I.words.push({t:q.t,x:q.x+ww*.42,y:q.y+wh/2,x0:q.x,x1:q.x+hsz*.85,sz:hsz/.72,col:'#222222',seen:1});wipe(q.x,q.y,q.x+hsz*.85,q.y+wh)})})}});
  I.lines=tracePicture(ink,d,g,s,W,H,u,mid<100,wiped).filter(function(l){ // frames around a play and lines under a title
    if(l.p.length>3||l.end!=='none'&&l.end!=='dot'||l.start!=='none'&&l.start!=='dot')return true;var w=l.x1-l.x0,h=l.y1-l.y0;
    if((w<h*.02||h<w*.02)&&Math.max(w,h)>H*.35)return false;
    return !(h<u*.12&&wordy.some(function(r){return l.y0>r.y1-u*.3&&l.y0<r.y1+u*.45&&l.x0<r.x1&&l.x1>r.x0}))});I.u=u;
  return I;
}
function morph(m,w,h,r,grow){ // square grow or shrink, one direction at a time
  var t=new Uint8Array(w*h),o=new Uint8Array(w*h),x,y,k;
  for(y=0;y<h;y++){k=0;for(x=-r;x<w;x++){if(x+r<w&&m[y*w+x+r])k++;if(x-r-1>=0&&m[y*w+x-r-1])k--;if(x>=0)t[y*w+x]=grow?(k>0?1:0):(k===2*r+1?1:0)}}
  for(x=0;x<w;x++){k=0;for(y=-r;y<h;y++){if(y+r<h&&t[(y+r)*w+x])k++;if(y-r-1>=0&&t[(y-r-1)*w+x])k--;if(y>=0)o[y*w+x]=grow?(k>0?1:0):(k===2*r+1?1:0)}}
  return o;
}
function thin(m,w,h){ // Zhang-Suen: every line down to one pixel
  var L=[],i,ch=true,p=0;for(i=0;i<w*h;i++)if(m[i]){var x=i%w,y=(i-x)/w;if(x&&y&&x<w-1&&y<h-1)L.push(i);else m[i]=0}
  while(ch&&p++<60){ch=false;for(var st=0;st<2;st++){var del=[];L=L.filter(function(i){return m[i]});
    for(var k=0;k<L.length;k++){i=L[k];var a=m[i-w],b=m[i-w+1],c=m[i+1],d=m[i+w+1],e=m[i+w],f=m[i+w-1],g=m[i-1],q=m[i-w-1],n=a+b+c+d+e+f+g+q;if(n<2||n>6)continue;
      var t=(!a&&b)+(!b&&c)+(!c&&d)+(!d&&e)+(!e&&f)+(!f&&g)+(!g&&q)+(!q&&a);if(t!==1)continue;
      if(st?a*c*g||a*e*g:a*c*e||c*e*g)continue;del.push(i)}
    if(del.length){ch=true;del.forEach(function(i){m[i]=0})}}}
  // stair steps on slanted lines: drop every pixel the line does not need to stay joined
  L.forEach(function(i){if(!m[i])return;var v=[m[i+1],m[i-w+1],m[i-w],m[i-w-1],m[i-1],m[i+w-1],m[i+w],m[i+w+1]],n=0,c=0;v.forEach(function(q){if(q)n++});if(n<2)return;[0,2,4,6].forEach(function(k){var a=v[k]?0:1,b=v[k+1]?0:1,d=v[(k+2)%8]?0:1;c+=a-a*b*d});if(c===1)m[i]=0});
  return m;
}
function tracePicture(ink,d,g,s,W,H,u,inv,wiped){
  // one pass per colour, so lines of two colours that cross do not tangle
  var N=W*H,bin=new Uint8Array(N),cnt=new Int32Array(14),i;
  for(i=0;i<N;i++){if(!ink[i])continue;var k=1;if(s[i]>70){var r=d[i*4],gg=d[i*4+1],b=d[i*4+2],mx=Math.max(r,gg,b),dl=mx-Math.min(r,gg,b),h=mx===r?((gg-b)/dl+6)%6:mx===gg?(b-r)/dl+2:(r-gg)/dl+4;k=2+Math.round(h*2)%12}bin[i]=k;cnt[k]++}
  var out=[];
  for(var k0=1;k0<14;k0++){if(cnt[k0]<u*4)continue;
    var m=new Uint8Array(N);for(i=0;i<N;i++)if(bin[i]===k0||(k0===1&&bin[i]&&g[i]<70&&s[i]<110))m[i]=1;
    out=out.concat(traceMask(m,W,H,u,k0,d,inv,wiped));
  }
  return out;
}
function traceMask(m,W,H,u,key,d,inv,wiped){
  m=morph(morph(m,W,H,1,1),W,H,1,0);
  var C=comps(m,W,H,true),i;C.L.forEach(function(c){if(Math.max(c.w,c.h)<u*.22||c.a<u*.35){for(var y=c.y0;y<=c.y1;y++)for(var x=c.x0;x<=c.x1;x++)if(C.id[y*W+x]===c.n)m[y*W+x]=0}});
  var src=m.slice(),sk=thin(m,W,H),pix=[];for(i=0;i<W*H;i++)if(sk[i])pix.push(i);if(!pix.length)return [];
  var thick=function(i){var x=i%W,y=(i-x)/W,r=1;for(;r<u*.6;r++){for(var a=0;a<8;a++){var X=Math.round(x+Math.cos(a*.785)*r),Y=Math.round(y+Math.sin(a*.785)*r);if(X<0||Y<0||X>=W||Y>=H||!src[Y*W+X])return r}}return r};
  var nb=function(i){var o=[];[-W-1,-W,-W+1,-1,1,W-1,W,W+1].forEach(function(k){if(sk[i+k])o.push(i+k)});return o},J={},deg={};
  pix.forEach(function(i){deg[i]=nb(i).length});pix.forEach(function(i){if(deg[i]>2)J[i]=1});
  var lw=med(pix.filter(function(_,q){return q%5===0}).map(thick))||2,lwp=0,seen={},S=[],xy=function(i){return P(i%W,Math.floor(i/W))};
  for(i=0;i<W*H;i++)if(src[i])lwp++;lwp/=pix.length;
  pix.filter(function(i){return !J[i]}).sort(function(a,b){return deg[a]-deg[b]}).forEach(function(i){if(seen[i])return;var L=[i];seen[i]=1;for(;;){var q=nb(L[L.length-1]).filter(function(x){return !J[x]&&!seen[x]});if(!q.length)break;seen[q[0]]=1;L.push(q[0])}S.push(L)});
  var jn=function(i){var q=nb(i).filter(function(x){return J[x]});return q.length?q[0]:0};
  S=S.map(function(L){return {L:L,p:L.map(xy),j:[jn(L[0]),jn(L[L.length-1])],n:L.length}});
  // a T at the end of a line is a block: two short arms, straight across from each other
  var ends=[],hub={};S.forEach(function(q){q.j.forEach(function(j,e){if(j){var key=null;Object.keys(hub).forEach(function(h){if(hyp(xy(+h),xy(j))<=Math.max(3,lw*1.6))key=h});key=key||j;(hub[key]=hub[key]||[]).push({q:q,e:e})}})});
  Object.keys(hub).forEach(function(h){var A=hub[h],c=xy(+h),arm=A.filter(function(a){return a.q.n<u*.62&&!a.q.j[1-a.e]&&!a.q.dead});if(A.length-arm.length>1||arm.length!==2)return;
    var v=arm.map(function(a){var p=a.q.p[a.e?0:a.q.p.length-1];return P(p.x-c.x,p.y-c.y)}),l=v.map(function(q){return Math.hypot(q.x,q.y)});if(Math.min(l[0],l[1])<lw)return;var cs=(v[0].x*v[1].x+v[0].y*v[1].y)/(l[0]*l[1]||1),main=A.filter(function(a){return arm.indexOf(a)<0})[0];
    if(!main)return;var mp=main.q.p,me=main.e?mp[Math.max(0,mp.length-1-Math.round(u*.3))]:mp[Math.min(mp.length-1,Math.round(u*.3))],ml=hyp(me,c)||1,mx=(me.x-c.x)/ml,my=(me.y-c.y)/ml,wide=0;
    for(var bk=lwp*.5+1.5;bk<lwp*.5+u*.16;bk++){var n=0;[-1,1].forEach(function(sd){for(var r=0;r<u*.4;r+=.5){var X=Math.round(c.x+mx*bk-my*r*sd),Y=Math.round(c.y+my*bk+mx*r*sd);if(X<0||Y<0||X>=W||Y>=H||!src[Y*W+X])break;n+=.5}});wide=Math.max(wide,n)}
    var fwd=0;while(fwd<u*.5){var fx=Math.round(c.x-mx*fwd),fy=Math.round(c.y-my*fwd);if(fx<0||fy<0||fx>=W||fy>=H||!src[fy*W+fx])break;fwd+=.5}
    var fatHub=wide>lwp*1.75+1||fwd>lwp*.5+u*.07+1.2;
    if(cs<-.8&&!fatHub){arm.forEach(function(a){a.q.dead=1});main.q.cap=main.q.cap||{};main.q.cap[main.e]='block';main.q.j[main.e]=0}
    else if((fatHub||cs>-.75)&&l[0]<u*.6&&l[1]<u*.6){arm.forEach(function(a){a.q.dead=1});main.q.cap=main.q.cap||{};main.q.cap[main.e]='arrow';main.q.j[main.e]=0}});
  var o=[];S.forEach(function(q){if(q.dead)return;if(q.n<u*.2&&(q.j[0]||q.j[1]))return;if(q.n<u*.14)return;
    var K=Math.max(3,Math.round(u*.34)),fat=[q.L.slice(0,K),q.L.slice(-K)].map(function(t){var bi=t[0],bt=0;t.forEach(function(i){var k=thick(i);if(k>bt){bt=k;bi=i}});if(!(bt>1.75*lw+.6&&q.n>u*.3))return '';
      var n=0,bx=bi%W,by=(bi-bx)/W,rr=bt*1.4+1;for(var a=0;a<32;a++){var X=Math.round(bx+Math.cos(a*Math.PI/16)*rr),Y=Math.round(by+Math.sin(a*Math.PI/16)*rr);if(X>=0&&Y>=0&&X<W&&Y<H&&src[Y*W+X])n++}return n<=4&&bt>lwp*.95?'dot':'arrow'}),cap=q.cap||{};
    o.push({p:q.p,cap:[cap[0]||fat[0],cap[1]||fat[1]],gaps:0})});
  var dirn=function(p){var a=p[p.length-1],b=p[Math.max(0,p.length-1-Math.round(u*.28))],l=hyp(a,b)||1;return P((a.x-b.x)/l,(a.y-b.y)/l)};
  for(var guard=0;guard<400&&o.length<160;guard++){var best=null;
    for(i=0;i<o.length;i++)for(var ei=0;ei<2;ei++){if(o[i].cap[ei])continue;var a=ei?o[i].p:o[i].p.slice().reverse(),da=dirn(a),ae=a[a.length-1];
      for(var j=i+1;j<o.length;j++)for(var ej=0;ej<2;ej++){if(o[j].cap[ej])continue;var bp=o[j].p,be=ej?bp[bp.length-1]:bp[0],ds=hyp(ae,be),over=ds>u*.17&&wiped[Math.round((ae.y+be.y)/2)*W+Math.round((ae.x+be.x)/2)];if(ds>u*(over?1.5:.62))continue;
        var b=ej?bp:bp.slice().reverse(),db=dirn(b),v=P((be.x-ae.x)/(ds||1),(be.y-ae.y)/(ds||1)),al=-(da.x*db.x+da.y*db.y),f=ds>u*.17?da.x*v.x+da.y*v.y:1;
        if(ds>u*.17&&(al<.8||f<.8)||over&&ds>u*.62&&(al<.9||f<.92))continue;if(al<.35&&ds>u*.1)continue;var c=ds/u*(over?2:6)+(1-al)*6+(1-f)*6;if(!best||c<best[0])best=[c,i,ei,j,ej,over?0:ds]}}
    if(!best)break;var A=o[best[1]],B=o[best[3]],pa=best[2]?A.p:A.p.slice().reverse(),pb=best[4]?B.p.slice().reverse():B.p;
    var nw={p:pa.concat(pb),cap:[A.cap[best[2]?0:1],B.cap[best[4]?0:1]],gaps:A.gaps+B.gaps+(best[5]>u*.17?1:0)};o=o.filter(function(_,q){return q!==best[1]&&q!==best[3]});o.push(nw)}
  return o.filter(function(q){return q.p.length>u*.45||(q.cap[0]||q.cap[1])&&q.p.length>u*.25}).map(function(q){
    var cs=[],st=Math.max(1,Math.floor(q.p.length/25));for(var i=0;i<q.p.length;i+=st){var z=Math.round(q.p[i].y)*W+Math.round(q.p[i].x);cs.push([d[z*4],d[z*4+1],d[z*4+2]])}
    var c=key===1?'#000000':hex([0,1,2].map(function(z){return med(cs.map(function(v){return v[z]}))}));
    var pts=simplify(q.p,u*.09),fine=simplify(q.p,u*.06),z=zigRun(fine,u),wig=!!z,sts=null;
    if(z){var A=simplify(fine.slice(0,z[0]+1),u*.12),M=unwave(fine.slice(z[0],z[1]+1),u*.65),B=simplify(fine.slice(z[1]),u*.12);if(z[0]===0)A=[fine[0]];if(z[1]===fine.length-1)B=[fine[fine.length-1]];
      pts=A.concat(M.slice(1),B.slice(1));sts=[];for(var i0=1;i0<pts.length;i0++)sts.push(i0<A.length||i0>=A.length+M.length-1?'solid':'zig')}
    var xs=pts.map(function(p){return p.x}),ys=pts.map(function(p){return p.y});
    return {p:pts,sts:sts,st:wig?'zig':q.gaps>=2?'dashed':'solid',end:q.cap[1]||'none',start:q.cap[0]||'none',c:c,x0:Math.min.apply(0,xs),x1:Math.max.apply(0,xs),y0:Math.min.apply(0,ys),y1:Math.max.apply(0,ys)}});
}
// The stretch of a traced line that zigzags: short legs, turning one way then the other
function zigRun(p,u){
  var best=null,a=-1,turn=function(i){return Math.atan2((p[i].x-p[i-1].x)*(p[i+1].y-p[i].y)-(p[i].y-p[i-1].y)*(p[i+1].x-p[i].x),(p[i].x-p[i-1].x)*(p[i+1].x-p[i].x)+(p[i].y-p[i-1].y)*(p[i+1].y-p[i].y))};
  for(var i=1;i<p.length;i++){var t=i<p.length-1?turn(i):0,ok=Math.abs(t)>.6&&hyp(p[i],p[i-1])<u*1.1&&(a<0||t*turn(i-1)<0);
    if(ok){if(a<0)a=i}else{if(a>=0&&i-a>=4&&(!best||i-a>best[1]-best[0]))best=[a-1,i];a=-1;if(Math.abs(t)>.6&&hyp(p[i],p[i-1])<u*1.1)a=i}}
  return best;
}
function simplify(p,e){
  if(p.length<3)return p.slice();var a=p[0],b=p[p.length-1],l=hyp(a,b),md=0,mi=0;
  for(var i=1;i<p.length-1;i++){var ds=l<.01?hyp(p[i],a):Math.abs((b.x-a.x)*(a.y-p[i].y)-(a.x-p[i].x)*(b.y-a.y))/l;if(ds>md){md=ds;mi=i}}
  if(md<=e)return [a,b];return simplify(p.slice(0,mi+1),e).slice(0,-1).concat(simplify(p.slice(mi),e));
}

/* ---------- everything together ---------- */
function shader(cv,k){ // half-shaded linemen: compare the two sides of the circle
  var x=cv.getContext('2d',{willReadFrequently:true}),W=cv.width;
  return function(o,u){var side=function(f){var v=[.35,.5,.65].map(function(q){var d=x.getImageData(Math.round((o.x+(f-.5)*u)*k),Math.round((o.y+(q-.5)*u)*k),1,1).data;return (d[0]*77+d[1]*150+d[2]*29)>>8});v.sort(function(a,b){return a-b});return v[1]};
    try{var a=side(.24),b=side(.76);if(Math.abs(a-b)>45)return a<b?'left':'right';if(Math.max(a,b)<110)return 'full'}catch(e){}return ''};
}
// Frames and table cells on a page picture: areas of paper closed in by lines, big enough to hold a play
function cells(cv){
  var k=Math.min(1,900/cv.width),W=Math.round(cv.width*k),H=Math.round(cv.height*k),c=document.createElement('canvas');c.width=W;c.height=H;var x=c.getContext('2d',{willReadFrequently:true});x.drawImage(cv,0,0,W,H);
  var d=x.getImageData(0,0,W,H).data,m=new Uint8Array(W*H),i;for(i=0;i<W*H;i++){var r=d[i*4],gg=d[i*4+1],b=d[i*4+2];m[i]=(r*77+gg*150+b*29>>8)<110&&Math.max(r,gg,b)-Math.min(r,gg,b)<70?1:0} // a coloured line of scrimmage does not split a play in two
 
  m=morph(m,W,H,1,1);
  // a scanned frame has gaps in it: a line most of the way across or down is closed up
  var x1,y1,n,a,b;for(x1=2;x1<W-2;x1++){n=0;a=-1;for(y1=0;y1<H;y1++)if(m[y1*W+x1]){n++;if(a<0)a=y1;b=y1}if(n>H*.42&&n>(b-a)*.62)for(y1=a;y1<=b;y1++)m[y1*W+x1]=2}
  for(y1=2;y1<H-2;y1++){n=0;a=-1;for(x1=0;x1<W;x1++)if(m[y1*W+x1]===1){n++;if(a<0)a=x1;b=x1}if(n>W*.42&&n>(b-a)*.62)for(x1=a;x1<=b;x1++)m[y1*W+x1]=2}
  for(i=0;i<W*H;i++)m[i]=m[i]?0:1;
  var L=comps(m,W,H,false).L.filter(function(c){return c.w>W*.17&&c.h>H*.085&&c.a>c.w*c.h*.55&&!(c.w>W*.93&&c.h>H*.9)&&c.w/c.h<4.5});
  L=L.filter(function(a){return !L.some(function(b){return b!==a&&b.a>a.a&&a.x0>=b.x0&&a.x1<=b.x1&&a.y0>=b.y0&&a.y1<=b.y1})});
  return L.map(function(c){return {x0:c.x0/k,y0:c.y0/k,x1:c.x1/k,y1:c.y1/k}}).sort(function(a,b){return Math.abs(a.y0-b.y0)>cv.height*.05?a.y0-b.y0:a.x0-b.x0});
}
function cut(cv,b,width){var w=b.x1-b.x0,h=b.y1-b.y0,k=Math.min(4,width/w),c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);var x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(cv,b.x0,b.y0,w,h,0,0,c.width,c.height);return {cv:c,k:k}}
// A page picture: each frame on it, or the whole page when it has none. big(box) may give a sharper cut of the page
function doPicture(cv,boxes,big){
  var L=(boxes&&boxes.length?boxes:cells(cv)).slice(0,24),out=[],miss=[];
  L.forEach(function(b){var c=big?big(b):cut(cv,b,1400),got=seePicture(c.cv);if(!got.length)miss.push(b);got.forEach(function(p){['x0','x1'].forEach(function(q){p.crop[q]=b.x0+p.crop[q]/c.k});['y0','y1'].forEach(function(q){p.crop[q]=b.y0+p.crop[q]/c.k});out.push(p)})});
  out.miss=miss.filter(function(b){return drawn(cv,b)});if(out.length)return out;
  return seePicture(cv);
}
// Is there a drawing in this frame, or is it blank or only words? Drawings have long connected strokes
function drawn(cv,b){
  var c=cut(cv,b,400).cv,W=c.width,H=c.height,d=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data,m=new Uint8Array(W*H);
  for(var i=0;i<W*H;i++)m[i]=(d[i*4]*77+d[i*4+1]*150+d[i*4+2]*29>>8)<150?1:0;
  return comps(m,W,H,true).L.filter(function(o){return o.x0>4&&o.y0>4&&o.x1<W-5&&o.y1<H-5&&Math.max(o.w,o.h)>W*.07&&o.a<o.w*o.h*.45}).length>2;
}
// Dark lines first; a drawing with thin or grey circles gets a second, softer look
function seePicture(cv,deep){var t0=Date.now(),r=doItems(itemsFromPicture(cv),cv,1);if(r.length)return r;
  if(Date.now()-t0>3500)return r; // a page of print: slow to read and nothing to find
  var I=itemsFromPicture(cv,true);r=doItems(I,cv,1);if(r.length||deep||Date.now()-t0>6000)return r;
  // a small drawing on a page of words: find a row of matching circles and look again, closer
  var rows=[];I.seen.forEach(function(o){var q=I.seen.filter(function(p){return Math.abs(p.y-o.y)<o.h*.35&&Math.abs(p.h-o.h)<o.h*.25&&Math.abs(p.w-o.w)<o.w*.25&&Math.abs(p.x-o.x)<o.w*9});if(q.length>3&&!rows.some(function(z){return Math.abs(z.y-o.y)<o.h*3&&Math.abs(z.x-o.x)<o.w*12}))rows.push({x:med(q.map(function(p){return p.x})),y:o.y,w:o.w,h:o.h,n:q.length})});
  rows.sort(function(a,b){return b.n-a.n}).slice(0,4).forEach(function(z){var b={x0:Math.max(0,z.x-z.w*13),x1:Math.min(cv.width,z.x+z.w*13),y0:Math.max(0,z.y-z.w*11),y1:Math.min(cv.height,z.y+z.w*8)};if(b.x1-b.x0>cv.width*.85)return;
    var c=cut(cv,b,1400);seePicture(c.cv,true).slice(0,1).forEach(function(p){['x0','x1'].forEach(function(q){p.crop[q]=b.x0+p.crop[q]/c.k});['y0','y1'].forEach(function(q){p.crop[q]=b.y0+p.crop[q]/c.k});r.push(p)})});
  return r}
function doItems(I,cv,k){
  var res=[];
  findPlays(I).forEach(function(F){
    var G=gather(I,F),T=F.hudl?hudlText(I,F):plainText(I,F,G);
    if(G.off.length<5&&!(F.hudl&&G.off.length+G.de.length>7)||!F.hudl&&G.off.filter(function(o){return !o.let}).length<6&&!G.de.length||I.raster&&(G.off.length>15||G.off.length<7||G.de.length>16||G.segs.length>70||G.de.length<3&&G.segs.length<5&&G.off.length!==11))return; // the last one: o's in a paragraph
    var r=toCard(I,F,G,I.raster?null:shader(cv,k)),c=r.card;c.play=T.name||'';
    if(F.hudl&&T.notes.length)c.frontNotes=T.notes.map(function(n){return (n.k?n.k+' - ':'')+n.t}).join('\n');
    (T.panels||[]).forEach(function(p,i){c[i?'covTitle':'frontTitle']=p.title;c[i?'coverageNotes':'frontNotes']=p.body});
    var pad=F.hudl?30*F.s:0;
    res.push({card:c,off:r.off,def:r.def,lines:r.lines,onPlayer:r.onPlayer,free:r.free,how:F.hudl?'hudl':I.raster?'picture':'drawn',
      crop:{x0:Math.max(0,(F.x0-(F.hudl?6*F.s:0))*k),y0:Math.max(0,(F.y0-pad)*k),x1:Math.min(cv.width,(F.x1+(F.hudl?6*F.s:0))*k),y1:Math.min(cv.height,((F.notes&&F.notes.length?I.h:F.y1)+4)*k)}});
  });
  return res;
}
async function pdfPage(pdf,n,O){
  var pg=await pdf.getPage(n),vp=pg.getViewport({scale:1}),k=Math.min(3,1500/vp.width);vp=pg.getViewport({scale:k});
  var cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);var x=cv.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);
  await pg.render({canvasContext:x,viewport:vp}).promise;
  var plays=[],words=0,table=null;
  try{ // one page that can't be read must not stop the rest of the file: it is kept as a picture
  var R=await readPage(pg,O),I=itemsFromPdf(R),pic=0;plays=doItems(I,cv,k);words=I.words.length;
  if(!plays.length)table=hudlTable(I);
  if(!plays.length&&!table){R.imgs.forEach(function(q){pic=Math.max(pic,(q.x1-q.x0)*(q.y1-q.y0)/(R.w*R.h))});
    if(pic>.08||R.imgs.length>2&&pic>.02){
      var im=R.imgs.map(function(q){return {x0:q.x0*k,x1:q.x1*k,y0:q.y0*k,y1:q.y1*k,s:(q.x1-q.x0)*(q.y1-q.y0)/(R.w*R.h)}}).filter(function(q){return q.s>.03&&q.s<.7&&q.x1-q.x0>cv.width*.17}).sort(function(a,b){return Math.abs(a.y0-b.y0)>cv.height*.04?a.y0-b.y0:a.x0-b.x0}),hi=null;
      if(!im.length)im=cells(cv);
      if(im.length&&im.length<25&&im.some(function(b){return b.x1-b.x0<cv.width*.7})){ // small drawings: draw the page again, larger, so there is enough to read
        var z=Math.min(2.6,1300/Math.min.apply(0,im.map(function(b){return b.x1-b.x0}))),v2=pg.getViewport({scale:k*z});hi=document.createElement('canvas');hi.width=Math.round(v2.width);hi.height=Math.round(v2.height);var hx=hi.getContext('2d');hx.fillStyle='#fff';hx.fillRect(0,0,hi.width,hi.height);await pg.render({canvasContext:hx,viewport:v2}).promise;
        plays=doPicture(cv,im,function(b){var c=cut(hi,{x0:b.x0*z,x1:b.x1*z,y0:b.y0*z,y1:b.y1*z},1400);return {cv:c.cv,k:c.k*z}});hi.width=1}
      else plays=doPicture(cv,im)}}
  }catch(e){if(window.console)console.warn('Page '+n+' could not be read',e)}
  try{pg.cleanup()}catch(e){}
  return {canvas:cv,plays:plays,words:words,table:table,missed:plays.length&&plays.miss||[]};
}
async function picture(file){
  var url=URL.createObjectURL(file);
  try{var im=await new Promise(function(ok,no){var i=new Image();i.onload=function(){ok(i)};i.onerror=function(){no(new Error('That picture could not be opened. Try a PNG or JPG.'))};i.src=url});
    var k=1500/im.naturalWidth;if(im.naturalHeight*k>2200)k=2200/im.naturalHeight;if(k>2.5)k=2.5;
    var cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*k);cv.height=Math.round(im.naturalHeight*k);var x=cv.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.imageSmoothingQuality='high';x.drawImage(im,0,0,cv.width,cv.height);
    var got=doPicture(cv);return {canvas:cv,plays:got,words:0,missed:got.length&&got.miss||[]};
  }finally{URL.revokeObjectURL(url)}
}
window.JBPlaybookImport={pdfPage:pdfPage,picture:picture,_t:{readPage:readPage,cells:cells,seePicture:seePicture,itemsFromPdf:itemsFromPdf,itemsFromPicture:itemsFromPicture,findPlays:findPlays,gather:gather,outlineRows:outlineRows,glyphKey:glyphKey,GLYPHS:GLYPHS}};
})();
