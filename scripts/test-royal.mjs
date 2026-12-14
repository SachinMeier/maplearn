import {spawn} from 'node:child_process';
const port=4191,base=`http://127.0.0.1:${port}/`;
const server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const run=file=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,[file],{stdio:'inherit',env:{...process.env,ROYAL_BASE_URL:base}});p.once('error',reject);p.once('exit',code=>code===0?resolve():reject(Error(`${file} exited ${code}`)));});
try{
 let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}
 if(!ready)throw Error('Royal review server failed to start');
 for(const file of ['check-refresh.mjs','check-card-motion.mjs','check-layered-motion.mjs','check-control-focus.mjs','check-pill-spacing.mjs','check-wrap-colors.mjs','check-frontispiece.mjs'])await run(file);
}finally{server.kill();}
