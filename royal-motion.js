import { createShipMotion } from './ship-motion.js';
// The held instrument turns slowly; the illustration, pedestal and hands stay still.
// Orthographic ring projection keeps the motion spherical rather than spinning a flat picture.
const svg = document.querySelector('.held-astrolabe');
if (svg) {
  const ns = 'http://www.w3.org/2000/svg';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(min-width: 900px)');
  const home = document.getElementById('home');
  const container = document.getElementById('world-options');
  const ship = createShipMotion(container.querySelector('.fresco-ship'));
  const bands = [
    [[1,0,0], [0,1,0]],
    [[0,0,1], [0,1,0]],
    [[1,0,0], [0,.5,.8660254]],
  ];
  const parts = bands.map(() => ['back','front'].map(side => {
    const group = document.createElementNS(ns, 'g');
    const paths = [['#674825',8],['url(#armillary-brass)',5],['#775627',.9]].map(([stroke,width],i) => {
      const path = document.createElementNS(ns,'path');
      for (const [key,value] of Object.entries({fill:'none',stroke,'stroke-width':width,'stroke-linejoin':'round'})) path.setAttribute(key,value);
      if (i===2) path.setAttribute('stroke-dasharray','1 7');
      group.append(path); return path;
    });
    svg.querySelector(`.astrolabe-${side}`).append(group);return paths;
  }));
  const project = (p,phase) => {
    const x=p[0]*Math.cos(phase)+p[2]*Math.sin(phase), z=-p[0]*Math.sin(phase)+p[2]*Math.cos(phase);
    const y=p[1]*Math.cos(.32)-z*Math.sin(.32), depth=p[1]*Math.sin(.32)+z*Math.cos(.32);
    return [140+(x*Math.cos(-.28)-y*Math.sin(-.28))*106,144+(x*Math.sin(-.28)+y*Math.cos(-.28))*106,depth];
  };
  function paint(phase) {
    bands.forEach(([u,v],i)=>{
      const commands=['',''];let previous=-1;
      for(let j=0;j<=96;j++){
        const t=j*Math.PI/48;const p=project(u.map((x,k)=>x*Math.cos(t)+v[k]*Math.sin(t)),phase);
        const side=p[2]>=0?1:0;commands[side]+=`${side===previous?'L':'M'}${p[0].toFixed(2)},${p[1].toFixed(2)}`;previous=side;
      }
      parts[i].forEach((paths,side)=>paths.forEach(path=>path.setAttribute('d',commands[side])));
    });
  }
  let visible=false,frame=0,last=0,elapsed=0;
  const tick=now=>{
    if(last && now-last>=40){elapsed+=Math.min(now-last,80);paint(.45+elapsed/84000*Math.PI*2);ship.paint(elapsed);last=now;}
    else if(!last)last=now;
    frame=requestAnimationFrame(tick);
  };
  function sync(){
    cancelAnimationFrame(frame);frame=0;last=0;
    const active=visible&&desktop.matches&&!reduced.matches&&!document.hidden&&!home.hidden;
    svg.dataset.motion=active?'running':'paused';
    container.dataset.motion=active?'running':'paused';
    if(reduced.matches)ship.paint(0);
    if(active)frame=requestAnimationFrame(tick);
  }
  paint(.45);
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync();},{threshold:.08}).observe(container);
  new MutationObserver(sync).observe(home,{attributes:true,attributeFilter:['hidden']});
  reduced.addEventListener('change',sync);desktop.addEventListener('change',sync);document.addEventListener('visibilitychange',sync);
}
