// Keep pointer interactions quiet while retaining a keyboard-only focus cue.
const root=document.documentElement;
root.dataset.input='pointer';
document.addEventListener('pointerdown',()=>{root.dataset.input='pointer';},true);
document.addEventListener('keydown',event=>{
  if(event.key==='Tab'||event.key.startsWith('Arrow'))root.dataset.input='keyboard';
},true);

// Match the text cell to the curved face of the intact placard artwork. The
// outer scrollwork scales with the SVG, so fixed text padding alone is uneven.
const pill=document.getElementById('country-pill');
if(pill){
 const name=document.getElementById('country-name'),progress=document.getElementById('progress');
 const context=document.createElement('canvas').getContext('2d');
 const faceRatio=92/640;
 let frame=0;
 function align(){
  frame=0;if(!pill.getBoundingClientRect().width)return;
  const style=getComputedStyle(name),ornament=getComputedStyle(pill,'::before');
  context.font=style.font;
  const text=context.measureText(name.textContent).width;
  const padding=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight);
  const overhang=-parseFloat(ornament.left);
  const desired=(text+padding+progress.getBoundingClientRect().width+2*(2*faceRatio*overhang-overhang))/(1-2*faceRatio);
  const width=`${Math.ceil(desired)}px`;
  if(pill.style.width!==width)pill.style.width=width;
  // CSS still applies its responsive min/max width and mobile flex sizing.
  const inset=Math.max(0,faceRatio*(pill.getBoundingClientRect().width+2*overhang)-overhang);
  const value=`${inset.toFixed(2)}px`;
  if(pill.style.getPropertyValue('--pill-face-inset')!==value)pill.style.setProperty('--pill-face-inset',value);
 }
 const queue=()=>{if(!frame)frame=requestAnimationFrame(align);};
 new MutationObserver(queue).observe(pill,{childList:true,subtree:true,characterData:true});
 new ResizeObserver(queue).observe(pill);
 window.addEventListener('resize',queue);
 document.fonts.ready.then(queue);queue();
}
