import {writeFileSync} from 'node:fs';
// Sculpted gilded globus cruciger, with pierced foliage and jewelled bands.
let rim='', pearls='', gems='';
for(let i=0;i<72;i++){
 const a=i*Math.PI/36,x=120+62*Math.cos(a),y=146+62*Math.sin(a);
 rim+=`<circle cx="${x}" cy="${y}" r=".8" fill="url(#pearl)"/>`;
}
// Pearl rows and stones follow the same quadratic curves as the gold bands.
const quadratic=(a,b,c,t)=>(1-t)**2*a+2*(1-t)*t*b+t*t*c;
for(let i=0;i<15;i++){
 const t=(i+.5)/15,x=quadratic(59,120,181,t);
 // Leave the central meridian unobstructed at the band intersection.
 if(x>105 && x<122)continue;
 for(const y of [quadratic(144,168,144,t),quadratic(153,177,153,t)])
   pearls+=`<circle cx="${x}" cy="${y}" r=".8" fill="url(#pearl)"/>`;
}
const gem=(x,y,angle=0)=>`<g class="band-gem" transform="translate(${x} ${y}) rotate(${angle})"><path d="M0-3.3L2.5 0 0 3.3-2.5 0Z" fill="url(#ruby)" stroke="#d8b978" stroke-width=".65"/><path d="M-.5-1.8L.6-.5" stroke="#bb8370" stroke-width=".45"/></g>`;
for(const t of [.16,.33,.73,.89]){
 const x=quadratic(120,106.5,121,t),y=quadratic(81,143,210,t);
 const dx=2*(1-t)*(106.5-120)+2*t*(121-106.5),dy=2*(1-t)*(143-81)+2*t*(210-143);
 gems+=gem(x,y,-Math.atan2(dx,dy)*180/Math.PI);
}
for(const t of [.18,.82])gems+=gem(quadratic(59,120,181,t),quadratic(147.5,171.5,147.5,t),Math.atan2(48*(1-2*t),122)*180/Math.PI);
const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 250"><title>Gilded cross-bearing orb with pearl bands and gold leaves</title><defs>
<radialGradient id="sphere" cx=".31" cy=".23" r=".8"><stop stop-color="#ddc58a"/><stop offset=".26" stop-color="#c7a461"/><stop offset=".62" stop-color="#aa8646"/><stop offset=".86" stop-color="#86642f"/><stop offset="1" stop-color="#b69352"/></radialGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2=".6"><stop stop-color="#8d703f"/><stop offset=".22" stop-color="#dfc58b"/><stop offset=".43" stop-color="#bd9a58"/><stop offset=".66" stop-color="#d5b87a"/><stop offset="1" stop-color="#8b6a37"/></linearGradient>
<radialGradient id="pearl" cx=".3" cy=".25"><stop stop-color="#e9d6ac"/><stop offset=".4" stop-color="#d5bb83"/><stop offset="1" stop-color="#846129"/></radialGradient>
<radialGradient id="ruby" cx=".3" cy=".2"><stop stop-color="#a5705c"/><stop offset=".4" stop-color="#713f32"/><stop offset="1" stop-color="#4d3025"/></radialGradient>
<pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4L4 0" stroke="#513f20" stroke-width=".45" opacity=".25"/></pattern>
<g id="foliage" fill="url(#gold)" stroke="#8a672d" stroke-width=".7"><path d="M113 229C81 231 45 214 41 188C37 167 52 159 61 170C69 181 54 190 49 179C51 195 65 190 67 179C67 165 53 155 41 164C22 179 38 215 66 226C78 232 98 234 113 229Z"/><path d="M48 205Q19 207 26 187Q41 186 48 205M58 217Q29 225 35 208Q50 201 58 217M76 226Q54 241 51 225Q62 215 76 226M46 186Q29 177 40 166Q50 173 46 186"/><path d="M41 187Q46 217 102 230" stroke="#d7ba7f" fill="none"/></g>
</defs>
<g stroke="#775426" stroke-width="1">
<ellipse cx="120" cy="233" rx="49" ry="5" fill="#101910" opacity=".3" stroke="none"/>
<use href="#foliage"/><use href="#foliage" transform="translate(240 0) scale(-1 1)"/>
<path d="M111 211Q120 206 129 211L126 220Q144 225 148 230H92Q96 225 114 220Z" fill="url(#gold)"/><ellipse cx="120" cy="229" rx="29" ry="3" fill="url(#gold)"/>
<circle cx="120" cy="146" r="65" fill="url(#sphere)"/><circle cx="120" cy="146" r="65" fill="url(#hatch)"/><circle cx="120" cy="146" r="63" fill="none" stroke="#ebc979"/>
<path d="M60 141Q120 165 180 141L182 154Q120 178 58 154Z" fill="url(#gold)"/>
<path d="M114 81Q101 142 115 210H127Q112 144 126 81Z" fill="url(#gold)"/>
<path d="M116 84Q104 145 117 207M123 84Q111 145 124 207M59 144Q120 168 181 144M59 153Q120 177 181 153" fill="none" stroke="#ddc18a" stroke-width=".9"/>
${rim}${pearls}${gems}
<path d="M109 81L112 75H128L131 81L126 86H114Z" fill="url(#gold)"/><ellipse cx="120" cy="73" rx="9" ry="5" fill="url(#gold)"/>
<!-- Trefoil terminals, inset enamels, pearls and chased bevels. -->
<path d="M115 68V43H99C92 49 86 43 90 38C82 35 85 27 91 28C88 20 96 17 100 24H112V19C105 14 109 7 115 9C115 1 125 1 125 9C131 7 135 14 128 19V24H140C144 17 152 20 149 28C155 27 158 35 150 38C154 43 148 49 141 43H125V68Z" fill="url(#gold)" stroke="#b9944e" stroke-width="1.2"/>
<path d="M118 64V38H96V29H117V15H123V29H145V38H122V64Z" fill="#80591f" stroke="#f2cf7d" stroke-width=".7"/>
<path d="M120 17V61M98 33H142" fill="none" stroke="#d9b46b" stroke-width="2"/>
<path d="M120 28.5L124.5 33 120 37.5 115.5 33Z" fill="url(#ruby)" stroke="#d8b978" stroke-width=".9"/>
<circle cx="120" cy="10" r="2.5" fill="url(#pearl)"/><circle cx="93" cy="33" r="2.5" fill="url(#pearl)"/><circle cx="147" cy="33" r="2.5" fill="url(#pearl)"/><circle cx="120" cy="58" r="2.2" fill="url(#pearl)"/>
<path d="M69 121Q78 99 99 94" fill="none" stroke="#ddc591" opacity=".7" stroke-width="1.4"/>
<path d="M111 238L120 232L129 238L120 245Z" fill="url(#gold)"/><circle cx="120" cy="238" r="2" fill="url(#ruby)"/>
</g></svg>`;
writeFileSync(new URL('../assets/royal/frontispiece.svg',import.meta.url),svg+'\n');
