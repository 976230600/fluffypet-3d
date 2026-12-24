import * as THREE from 'three'

// Recessed bookcase against the far wall, with room-scale perspective and a
// prefiltered focal plane. It stays outside the walkable area.
export function readingCorner(wall:THREE.Group){
  const art=document.createElement('canvas')
  art.width=960;art.height=1000
  const c=art.getContext('2d')!
  function box(x:number,y:number,w:number,h:number,color:string){
    c.fillStyle=color;c.fillRect(x,y,w,h)
  }
  function oval(x:number,y:number,w:number,h:number,angle:number,color:string){
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,angle,0,Math.PI*2);c.fill()
  }
  function gradient(x:number,y:number,w:number,h:number,axis:boolean,colors:string[]){
    const g=c.createLinearGradient(x,y,x+(axis?w:0),y+(axis?0:h))
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v))
    c.fillStyle=g;c.fillRect(x,y,w,h)
  }
  // Cast shadow and timber carcass.
  c.shadowColor='#49271370';c.shadowOffsetX=19;c.shadowOffsetY=8;c.shadowBlur=25
  box(90,440,763,495,'#9b6139');c.shadowColor='transparent'
  for(const y of [468,704]){
    gradient(106,y,728,217,false,['#703e22','#aa6c3d','#ce8d51'])
    box(108,y,12,217,'#773e2466')
    box(106,y+198,728,19,'#efba7e')
  }
  for(const x of [87,829])gradient(x,443,32,507,true,['#ac693f','#d79962','#a96b42'])
  for(const x of [149,757])box(x,942,36,58,'#824c2d')
  const palette=['#87684d','#e3bda1','#778478','#6d8384','#f4d5ad','#b26746','#cc9262','#826a57']
  for(const [sx,end,y] of [[145,470,666],[476,789,903],[156,275,903]]){
    let i=0
    for(let x=sx;x<end;i++){
      const w=20+(i*23)%29,h=123+Math.round(36*Math.sin(i*8+sx))
      c.save();c.translate(x,y);if(x+w>=end)c.rotate(.23)
      box(0,-h,w,h,palette[(i+sx)%8]);box(1,-h,4,h,'#fff3d540')
      box(5,-h+19,w-10,6,'#fff1ca99');box(0,-16,w,4,'#ffe6ab70')
      c.restore();x+=w+2
    }
  }
  for(const y of [423,672,917])gradient(71,y,807,36,false,['#ffd29b','#e0a76c','#bd7747','#8d502a'])
  for(let i=0;i<4;i++)box(552-i*3,655-24*i,158+i*3,22,palette[i+2])
  gradient(323,773,122,127,true,['#ba815c','#f3dab8','#c19976'])
  box(353,793,64,22,'#fff1ce')
  // Sunlit terracotta planter and individual bent stems.
  for(let i=0;i<13;i++){
    const a=Math.sin(i*12.33)*1.37,b=260+90*Math.sin(i*4.58)
    const x=258+Math.sin(a)*b*.58,y=323-Math.cos(a)*b*.82
    c.beginPath();c.moveTo(260,350);c.quadraticCurveTo(257,232,x,y)
    c.strokeStyle='#688053';c.lineWidth=5;c.stroke()
    oval(x,y,30,60,a,palette[2])
    oval(x-5,y,28,59,a,['#789058','#96a659','#516d4b','#8d9d4e'][i%4])
  }
  oval(264,414,107,11,0,'#8d5b3560')
  gradient(186,303,149,115,true,['#d9895d','#ba6141','#853f27'])
  box(176,295,170,24,'#cb754a')
  // A linen picture frame leans against the wall.
  box(539,178,212,246,'#70482e');box(550,189,190,234,'#f9ead4')
  box(568,209,155,171,'#ecd4b3');oval(679,257,25,25,0,'#c65c37')
  oval(610,350,44,29,0,'#8b995f');oval(673,345,47,36,0,'#517570')
  const soft=document.createElement('canvas');soft.width=art.width;soft.height=art.height
  const s=soft.getContext('2d')!;s.filter='blur(9px)';s.drawImage(art,0,0)
  const map=new THREE.CanvasTexture(soft);map.colorSpace=THREE.SRGBColorSpace
  const shelf=new THREE.Mesh(new THREE.PlaneGeometry(1.41,1.47),new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false}))
  shelf.position.set(1.095,.735,-1.905);shelf.renderOrder=-1
  wall.add(shelf)
}
