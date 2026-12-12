// The editor owns the source texture: a pair of fibre bundles crossing at
// a warm focus. No screen readback or per-frame texture regeneration.
export function paintPlate(canvas,w,h){
  const c=canvas.getContext('2d',{alpha:false});
  const style=getComputedStyle(document.documentElement);
  const ink=k=>style.getPropertyValue('--'+k).trim();
  const scale=Math.min(1.6,devicePixelRatio,1600/Math.max(w,h));
  canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  c.fillStyle=ink('plate');c.fillRect(0,0,w,h);
  const light=document.documentElement.dataset.theme==='light';
  const bloom=(x,y,r,k,a)=>{
    const g=c.createRadialGradient(w*x,h*y,0,w*x,h*y,r*Math.max(w,h));
    g.addColorStop(0,ink(k));g.addColorStop(1,ink(k)+'00');
    c.globalAlpha=a;c.fillStyle=g;c.fillRect(0,0,w,h);
  };
  bloom(.11,.75,.66,'flare',.66);bloom(.91,.42,.68,'cool',.74);
  bloom(.37,.4,.32,'beam',light?.6:.18);bloom(.69,.32,.33,'aqua',.3);
  c.globalAlpha=.44;c.fillStyle=ink('grid');
  for(let y=10;y<h;y+=20)for(let x=10;x<w;x+=20)c.fillRect(x,y,1,1);
  function ribbon(start,finish,from,to,seed){
    const gradient=c.createLinearGradient(0,0,w,0);
    gradient.addColorStop(0,ink(from)+'66');gradient.addColorStop(.42,ink(from));gradient.addColorStop(.72,ink(to));gradient.addColorStop(1,ink(to)+'99');
    c.strokeStyle=gradient;
    for(let i=0;i<80;i++){
      const n=i/79-.5;const end=seed?-.15:.24;
      c.beginPath();c.moveTo(-2,(start+n*.43)*h);
      c.bezierCurveTo(w*(.24+n*.17), h*(end+n*.92), w*(.63+n*.3),h*(1.15-n*.77),w+2,h*(finish+n*.43));
      c.globalAlpha=(i%9===0?.85:.36)*(1-Math.abs(n)*1.5);
      c.lineWidth=i%9===0?1.32:.78;
      c.stroke();
    }
  }
  ribbon(.97,.06,'beam','aqua',false);
  c.save();c.translate(w,h);c.rotate(Math.PI);
  ribbon(.84,.24,'aqua','strand',true);c.restore();
  // Radial graduations belong to the texture; the moving field refracts them.
  c.save();c.translate(w*.47,h*.51);
  const radius=Math.min(w,h)*.344;
  c.strokeStyle=ink(light?'cool':'beam');c.lineWidth=.85;
  for(let j=0;j<180;j++){
    c.rotate(Math.PI/90);
    c.globalAlpha=j%5===0?.52:.23;
    c.beginPath();c.moveTo(0,radius);c.lineTo(0,radius+(j%15===0?12:j%5===0?7:3));c.stroke();
  }
  c.restore();c.globalAlpha=1;
}
export function swatch(canvas,kind){
  const ctx=canvas.getContext('2d');
  const read=k=>getComputedStyle(document.documentElement).getPropertyValue('--'+k).trim();
  canvas.width=canvas.height=96;
  const g=ctx.createRadialGradient(36,24,1,49,47,51);
  const tint=read(({glass:'ice',ferrofluid:'metal','elastic-gel':'gel'})[kind]);
  const bg=read('plate'),ink=read('text');
  for(const [p,c] of [[0,read('screen')],[.16,tint],[.55,kind==='ferrofluid'?bg:tint+'99'],[.76,bg],[.92,tint],[1,ink]])g.addColorStop(p,c);
  ctx.fillStyle=g;ctx.fillRect(0,0,96,96);
  ctx.strokeStyle=read('screen');ctx.lineWidth=2;ctx.globalAlpha=.5;
  for(let i=0;i<4;i++){ctx.beginPath();ctx.ellipse(47,45,38,10+i*3,-.48,0,Math.PI*2);ctx.stroke()}
}
