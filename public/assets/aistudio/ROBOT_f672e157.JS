(()=>{
  const c=document.createElement('canvas');
  c.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647';
  document.documentElement.appendChild(c);

  const x=c.getContext('2d');
  let W,H,rx,ry,mx,my,drag=false,ox=0,oy=0,idle=0,t=0,tick=0;
  const resize=()=>{
    W=c.width=innerWidth;H=c.height=innerHeight;
    if(rx===undefined){rx=W-85;ry=H-110;mx=W/2;my=H/2;}
  };
  resize();addEventListener('resize',resize);

  const smoke=[];
  function rr(X,Y,w,h,R,F){
    x.beginPath();x.moveTo(X+R,Y);
    x.arcTo(X+w,Y,X+w,Y+h,R);x.arcTo(X+w,Y+h,X,Y+h,R);
    x.arcTo(X,Y+h,X,Y,R);x.arcTo(X,Y,X+w,Y,R);x.closePath();
    if(F){x.fillStyle=F;x.fill()}
  }

  const hit=(cx,cy)=>Math.hypot(cx-rx,cy-(ry+10))<55;

  addEventListener('mousedown',e=>{
    if(e.button===0&&hit(e.clientX,e.clientY)){
      e.preventDefault();drag=true;idle=0;ox=e.clientX-rx;oy=e.clientY-ry;
      document.body.style.cursor='grabbing';
    }
  });
  addEventListener('mousemove',e=>{
    mx=e.clientX;my=e.clientY;idle=0;
    if(drag){
      rx=Math.max(45,Math.min(W-45,mx-ox));
      ry=Math.max(55,Math.min(H-75,my-oy));
    }else{
      document.body.style.cursor=hit(mx,my)?'grab':'';
    }
  });
  addEventListener('mouseup',()=>{if(drag){drag=false;document.body.style.cursor=hit(mx,my)?'grab':''}});

  (function loop(){
    t+=0.06;idle+=0.016;tick++;
    x.clearRect(0,0,W,H);

    const dx=mx-rx,dy=my-ry,ang=Math.atan2(dy,dx),dist=Math.min(1,Math.hypot(dx,dy)/250);
    const sleep=idle>5,bob=Math.sin(t)*(sleep?1.5:4),tx=sleep?0:Math.cos(ang)*dist*4,ty=sleep?3:Math.sin(ang)*dist*4;
    const sway=Math.sin(t*1.6)*12-tx*1.8;

    // Light, delicate continuous smoke wisp (spawns 1 small puff every 4 frames)
    if(tick%4===0){
      smoke.push({
        x:rx+sway*0.85+(Math.random()-0.5)*5,
        y:ry+68+bob,
        vx:(Math.random()-0.5)*0.4-tx*0.08,
        vy:0.35+Math.random()*0.4,
        r:2.5+Math.random()*2.5,
        a:0.32
      });
    }

    // 1. Subtle white smoke trail
    for(let i=smoke.length-1;i>=0;i--){
      const p=smoke[i];
      p.x+=p.vx+Math.sin(t+i)*0.15;
      p.y+=p.vy;
      p.r+=0.12;
      p.a-=0.009;
      if(p.a<=0){smoke.splice(i,1);continue;}
      x.fillStyle=`rgba(235,248,255,${p.a})`;
      x.beginPath();x.arc(p.x,p.y,p.r,0,Math.PI*2);x.fill();
    }

    // 2. Soft Aura
    const aura=x.createRadialGradient(rx,ry+10+bob,8,rx,ry+15+bob,70);
    aura.addColorStop(0,'rgba(56,189,248,0.25)');
    aura.addColorStop(0.6,'rgba(255,255,255,0.06)');
    aura.addColorStop(1,'rgba(0,0,0,0)');
    x.fillStyle=aura;x.beginPath();x.arc(rx,ry+15+bob,70,0,Math.PI*2);x.fill();

    // 3. Flowing Genie Tail
    const tg=x.createLinearGradient(rx,ry+24+bob,rx+sway,ry+75+bob);
    tg.addColorStop(0,'#ffffff');
    tg.addColorStop(0.5,'#7dd3fc');
    tg.addColorStop(1,'rgba(255,255,255,0.08)');
    x.fillStyle=tg;x.beginPath();
    x.moveTo(rx-18,ry+22+bob);
    x.bezierCurveTo(rx-18,ry+45+bob,rx+sway*0.5,ry+58+bob,rx+sway,ry+76+bob);
    x.bezierCurveTo(rx+sway*0.6+4,ry+58+bob,rx+18,ry+45+bob,rx+18,ry+22+bob);
    x.closePath();x.fill();

    // 4. Robot Head
    x.save();x.translate(rx+tx*0.4,ry+bob+ty*0.4);x.rotate(tx*0.015);
    x.strokeStyle='#cbd5e1';x.lineWidth=3.5;x.beginPath();x.moveTo(0,-26);x.lineTo(0,-40);x.stroke();
    const g=x.createRadialGradient(0,-43,1,0,-43,12);g.addColorStop(0,'#ff4d4d');g.addColorStop(1,'rgba(255,77,77,0)');
    x.fillStyle=g;x.beginPath();x.arc(0,-43,12,0,Math.PI*2);x.fill();
    x.fillStyle='#ff5c5c';x.beginPath();x.arc(0,-43,4,0,Math.PI*2);x.fill();

    x.strokeStyle='#cbd5e1';x.lineWidth=2;rr(35,-3,8,7,3.5);x.stroke();
    rr(-38,-10,9,20,4,'#cbd5e1');rr(29,-10,9,20,4,'#cbd5e1');
    rr(-32,-26,64,52,14,'#dbeafe');rr(-30,-24,60,48,13,'#ffffff');
    rr(-24,-18,48,36,10,'#090d16');

    [-14,14].forEach(px=>{const bg=x.createRadialGradient(px,7,1,px,7,8);bg.addColorStop(0,'rgba(244,114,182,0.5)');bg.addColorStop(1,'transparent');x.fillStyle=bg;x.beginPath();x.arc(px,7,8,0,Math.PI*2);x.fill()});
    [-10,10].forEach(ex=>{
      if(sleep){
        x.strokeStyle='#7dd3fc';x.lineWidth=2;x.lineCap='round';x.beginPath();x.arc(ex,-2,4.5,0.1*Math.PI,0.9*Math.PI);x.stroke();
      }else{
        x.fillStyle='#fff';x.beginPath();x.ellipse(ex,-2,5.5,6.5,0,0,Math.PI*2);x.fill();
        x.fillStyle='#0284c7';x.beginPath();x.arc(ex+tx*0.6,-2+ty*0.6,3.5,0,Math.PI*2);x.fill();
        x.fillStyle='#0f172a';x.beginPath();x.arc(ex+tx*0.7,-2+ty*0.7,1.8,0,Math.PI*2);x.fill();
        x.fillStyle='#fff';x.beginPath();x.arc(ex+tx*0.6-1,-3+ty*0.6,1,0,Math.PI*2);x.fill();
      }
    });
    x.strokeStyle='#38bdf8';x.lineWidth=2.5;x.lineCap='round';x.beginPath();x.arc(0,6,5.5,0.15*Math.PI,0.85*Math.PI);x.stroke();
    x.restore();

    if(sleep){x.fillStyle='#e0f2fe';x.font='bold 12px sans-serif';x.fillText('z',rx+26,ry-28-(t*6)%14);x.fillText('Z',rx+34,ry-36-(t*6)%14)}
    requestAnimationFrame(loop);
  })();
})();
