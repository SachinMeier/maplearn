import * as THREE from './assets/vendor/three/three.module.js';

const W = 1536, H = 1024;
const modulo = (n, d) => ((n % d) + d) % d;
// Only the tiny horizon ship travels. Its complete silhouette clears each edge.
export const distantShipOffset = seconds => 286 - modulo(286 + seconds * 22, 1680);
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const bezier = (a, b, c, t) => a.map((v, i) => (1-t)**2*v + 2*t*(1-t)*b[i] + t*t*c[i]);

// A cloth surface spans two curved leeches. Texture coordinates stay attached
// to its vertices; the yard and upper corners are pinned, while its foot lifts.
function makeSail(texture, spec, index) {
  const columns = 24, rows = 20, positions = [], uvs = [], indices = [], rest = [];
  for (let j=0; j<=rows; j++) for (let i=0; i<=columns; i++) {
    const u=i/columns, v=j/rows;
    const a=bezier(...spec.left,v), b=bezier(...spec.right,v);
    const original=lerp(a,b,u);
    original[1]+=Math.sin(Math.PI*u)*spec.foot*v*v;
    const x=original[0]+spec.shift[0], y=original[1]+spec.shift[1];
    positions.push(x,H-y,12); uvs.push(original[0]/W,1-original[1]/H);
    rest.push({x,y:H-y,u,v});
    if(i<columns&&j<rows){const k=j*(columns+1)+i;indices.push(k,k+columns+1,k+1,k+1,k+columns+1,k+columns+2);}
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({map:texture,transparent:true,alphaTest:.025,side:THREE.DoubleSide,roughness:1,metalness:0,depthWrite:false});
  const mesh=new THREE.Mesh(geometry,material);mesh.renderOrder=2;
  return {mesh, update(seconds){
    const position=geometry.attributes.position;
    const wind=seconds*Math.PI*2/6+index*.6;
    for(let k=0;k<rest.length;k++){
      const {x,y,u,v}=rest[k];
      const free=Math.sin(Math.PI*u)*v;
      const billow=Math.sin(wind+u*1.3-v*1.1);
      const flutter=Math.sin(seconds*Math.PI*2/2.4+u*7-v*3);
      // Whole cloth movement, with fixed yard and corners; no image-patch warp.
      position.setXYZ(k,x+free*(10*billow+2*flutter),y+free*(4*billow+2*flutter),12+free*(32+25*billow+7*flutter));
    }
    position.needsUpdate=true;geometry.computeVertexNormals();
  }};
}

export function createShipMotion(container) {
  if(!container)return {paint(){},ready:Promise.resolve(false)};
  let renderer;
  try{renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});}
  catch{return {paint(){},ready:Promise.resolve(false)};}
  renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.domElement.className='ship-motion';renderer.domElement.setAttribute('aria-hidden','true');
  const scene=new THREE.Scene();
  const camera=new THREE.OrthographicCamera(0,W,H,0,.1,3000);camera.position.z=1500;
  scene.add(new THREE.AmbientLight(0xffffff,2.3));
  const sun=new THREE.DirectionalLight(0xffedd4,.6);sun.position.set(-500,1200,2000);scene.add(sun);
  let elapsed=0,loaded=false,failed=false;
  let skyTexture,foreground,foregroundRest,ship,distantShip,sails=[];
  const loader=new THREE.TextureLoader();
  const texture=name=>loader.loadAsync(new URL(`./assets/royal/${name}`,import.meta.url).href).then(t=>{t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return t;});
  const plane=(width,height,mat,x,y,z)=>{
    const m=new THREE.Mesh(new THREE.PlaneGeometry(width,height),mat);m.position.set(x,y,z);scene.add(m);return m;
  };
  function paint(milliseconds){
    elapsed=milliseconds;if(!loaded||failed)return;
    const rect=container.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const width=Math.round(rect.width*.95),height=Math.round(width*H/W);
    const ratio=Math.min(devicePixelRatio,2);
    if(renderer.domElement.width!==Math.round(width*ratio)||renderer.domElement.height!==Math.round(height*ratio)){
      renderer.setPixelRatio(ratio);renderer.setSize(width,height,false);
    }
    const seconds=milliseconds/1000;
    skyTexture.offset.x=seconds*.0075;
    ship.position.x=0;
    distantShip.position.x=W/2+distantShipOffset(seconds);
    // Keep the original foam/waterline fixed against the hull. Only the water
    // well in front of it rolls, within the same continuous painted surface.
    const p=foreground.geometry.attributes.position;
    for(let k=0;k<p.count;k++){
      const [x,y,z]=foregroundRest[k],imageY=H/2-y;
      const depth=Math.max(0,Math.min(1,(imageY-825)/130));
      const sides=Math.sin(Math.PI*Math.max(0,Math.min(1,(x+W/2)/W)));
      p.setXYZ(k,x,y+depth*sides*8*Math.sin(x*.016-seconds*1.1),z);
    }
    p.needsUpdate=true;sails.forEach(s=>s.update(seconds));
    renderer.render(scene,camera);
    container.dataset.shipX=ship.position.x.toFixed(2);
    container.dataset.distantShipX=distantShipOffset(seconds).toFixed(2);
    container.dataset.cloudOffset=skyTexture.offset.x.toFixed(5);
  }
  const ready=Promise.all([texture('carrack-seascape.png'),texture('carrack-ship.png'),texture('carrack-foreground.png'),texture('carrack-distant.png'),texture('carrack.png')]).then(([backdrop,cloth,unified,distant,original])=>{
    skyTexture=backdrop.clone();skyTexture.wrapS=THREE.MirroredRepeatWrapping;skyTexture.needsUpdate=true;
    // Preserve the original irregular silhouette, excluding the opaque fixed
    // foreground so the drifting sky cannot create ghost masts or a new outline.
    const mask=document.createElement('canvas');mask.width=W;mask.height=H;
    const mx=mask.getContext('2d');mx.drawImage(original.image,0,0,W,H);
    mx.globalCompositeOperation='source-in';mx.fillStyle='#fff';mx.fillRect(0,0,W,H);
    mx.globalCompositeOperation='destination-out';mx.drawImage(unified.image,0,0,W,H);
    mx.globalCompositeOperation='destination-over';mx.fillStyle='#000';mx.fillRect(0,0,W,H);
    const skyMask=new THREE.CanvasTexture(mask);
    plane(W,H,new THREE.MeshBasicMaterial({map:skyTexture,alphaMap:skyMask,transparent:true,depthWrite:false}),W/2,H/2,-50);
    distantShip=plane(W,H,new THREE.MeshBasicMaterial({map:distant,transparent:true,depthWrite:false,alphaTest:.015}),W/2,H/2-28,-10);
    distantShip.renderOrder=1;
    ship=new THREE.Group();scene.add(ship);
    // The entire hull, its foam and ocean share one unbroken painted layer.
    foreground=new THREE.Mesh(new THREE.PlaneGeometry(W,H,64,42),new THREE.MeshBasicMaterial({map:unified,transparent:true,depthWrite:false}));
    foreground.position.set(W/2,H/2,80);foreground.renderOrder=3;ship.add(foreground);
    const pos=foreground.geometry.attributes.position;
    foregroundRest=Array.from({length:pos.count},(_,i)=>[pos.getX(i),pos.getY(i),pos.getZ(i)]);
    const specs=[
      {left:[[599,257],[493,414],[582,644]],right:[[947,250],[797,385],[832,599]],foot:-75,shift:[0,0]},
      {left:[[348,345],[292,431],[355,516]],right:[[568,340],[533,453],[541,544]],foot:-60,shift:[0,0]},
      {left:[[693,84],[661,142],[655,219]],right:[[827,91],[835,153],[853,200]],foot:-40,shift:[0,0]},
      {left:[[435,214],[407,258],[398,315]],right:[[535,220],[535,267],[550,317]],foot:-30,shift:[0,0]},
      {left:[[1048,324],[950,391],[875,542]],right:[[1158,254],[1094,392],[1136,502]],foot:-65,shift:[0,0]},
    ];
    sails=specs.map((s,i)=>makeSail(cloth,s,i));sails.forEach(s=>ship.add(s.mesh));
    container.append(renderer.domElement);container.classList.add('has-motion','ship-scene');container.dataset.renderer='three';loaded=true;paint(elapsed);return true;
  }).catch(()=>{failed=true;renderer.dispose();renderer.domElement.remove();container.classList.remove('has-motion','ship-scene');return false;});
  renderer.domElement.addEventListener('webglcontextlost',()=>{failed=true;container.classList.remove('has-motion','ship-scene');renderer.domElement.hidden=true;});
  new ResizeObserver(()=>paint(elapsed)).observe(container);
  return {paint,ready};
}
