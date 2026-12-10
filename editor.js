'use strict';
const $ = id => document.getElementById(id);
const canvas = $('screen'), ctx = canvas.getContext('2d');
const assets = [];
let shots = [], selected = 0, busy = false, running = false, stop = false;
const status = message => { $('status').textContent = message; };
const norm = value => value.trim().toLowerCase();
const seconds = value => value.toFixed(2) + 's';
function button(text, action, cls='') {
  const element = document.createElement('button');
  element.textContent = text; element.className = cls; element.onclick = action;
  return element;
}
function setBusy(value) {
  busy = value;
  for (const id of ['drop','draft','export','title','details','assets','strip']) {
    $(id).inert = value;
  }
  $('draft').disabled = !assets.length || value;
  $('export').disabled = !shots.length || value || !window.MediaRecorder || !canvas.captureStream;
  $('play').disabled = !shots.length || (value && !running);
}
function listen(element, event, action) {
  return new Promise((resolve,reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      element.removeEventListener(event, ok); element.removeEventListener('error', fail);
    };
    const ok = () => {cleanup(); resolve();};
    const fail = () => {cleanup(); reject(new Error('Media could not be decoded'));};
    const timer = setTimeout(fail, 8000);
    element.addEventListener(event,ok,{once:true}); element.addEventListener('error',fail,{once:true});
    try {action();} catch (err) {cleanup(); reject(err);}
  });
}
async function seek(asset,t) {
  if (!asset.video || Math.abs(asset.media.currentTime-t)<.025) return;
  await listen(asset.media,'seeked',()=>{asset.media.currentTime=t;});
}
function drawCover(context,media,width,height) {
  const w = media.videoWidth || media.naturalWidth, h = media.videoHeight || media.naturalHeight;
  const scale = Math.max(width/w,height/h);
  context.drawImage(media,(width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale);
}
// Rank candidate moments using local contrast and exposure. Grouping uses explicit activity tags.
async function inspect(file) {
  const video = file.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(file.name);
  const media = document.createElement(video?'video':'img'), url = URL.createObjectURL(file);
  try {
    media.muted = true; media.playsInline = true;
    await listen(media,video?'loadeddata':'load',()=>{media.src=url;});
    if (video && (!Number.isFinite(media.duration)||media.duration<=0)) throw Error('Invalid duration');
    const duration = video ? media.duration : 8;
    const name = file.name.replace(/\.[^.]+$/,'').replace(/[_-]/g,' ');
    const groups = {coffee:/coffee|cafe|latte/i, commute:/train|bus|commute/i, study:/study|library|lecture/i, gym:/gym|workout/i};
    const group = Object.keys(groups).find(k=>groups[k].test(name)) || '';
    const asset = {media,video,duration,name,group,url,best:0,score:-Infinity};
    const thumb=document.createElement('canvas'); thumb.width=90; thumb.height=120;
    const c=thumb.getContext('2d',{willReadFrequently:true});
    for(const f of video?[.08,.3,.55,.78]:[0]) {
      const t=Math.max(0,duration-1.5)*f;
      await seek(asset,t); drawCover(c,media,90,120);
      const pixels=c.getImageData(0,0,90,120).data;
      let edges=0, exposure=0;
      for(let i=4;i<pixels.length;i+=16) {
        edges+=Math.abs(pixels[i]-pixels[i-4]);
        exposure+=Math.abs(pixels[i]-128);
      }
      const score=edges-.12*exposure;
      if(score>asset.score) Object.assign(asset,{best:t,score,thumb:thumb.toDataURL('image/jpeg',.75)});
    }
    return asset;
  } catch(error) {URL.revokeObjectURL(url); throw error;}
}
async function addFiles(files) {
  if(busy || !files.length)return;
  setBusy(true); const skipped=[];
  for(const file of files) {
    status('Reading '+file.name+'…');
    try {assets.push(await inspect(file));} catch {skipped.push(file.name);}
  }
  renderAssets(); setBusy(false);
  status(assets.length+' items in your gallery.'+(skipped.length?' Could not open '+skipped.join(', ')+'. Try JPEG or H.264 MP4.':''));
}
function thumbnail(asset) {
  const image=new Image(); image.src=asset.thumb; image.alt=''; return image;
}
function renderAssets() {
  $('assets').replaceChildren(...assets.map(a=>{
    const row=document.createElement('div'), info=document.createElement('div');
    row.className='row'; const name=document.createElement('small'); name.textContent=a.name;
    const field=document.createElement('input'); field.placeholder='Activity, e.g. coffee'; field.value=a.group;
    field.setAttribute('aria-label','Activity for '+a.name);
    field.onchange=()=>{a.group=field.value.trim(); render();};
    info.append(name,field); row.append(thumbnail(a),info); return row;
  }));
}
function newShot(a,length=1.5) {
  const len=Math.min(length,a.duration);
  return {a,len,start:Math.min(a.best,a.duration-len),label:a.group,time:''};
}
function makeDraft() {
  if(shots.length && !confirm('Rebuild the timeline from your gallery? This replaces your current cut.'))return;
  const count=Math.min(20,assets.length);
  shots=Array.from({length:count},(_,i)=>newShot(assets[Math.floor(i*assets.length/count)]));
  selected=0; render(); status('Draft ready. Select a shot to trim, label or replace it.');
}
function paint(shot,index,elapsed,still=false) {
  const w=canvas.width,h=canvas.height;
  ctx.fillStyle='#29382e'; ctx.fillRect(0,0,w,h); ctx.textAlign='center'; ctx.fillStyle='#fff3ca';
  if(!shot){ctx.font='italic 54px Georgia';ctx.fillText('Your mini vlog',w/2,h/2);return;}
  drawCover(ctx,shot.a.media,w,h);
  ctx.shadowColor='#171811'; ctx.shadowBlur=7; ctx.fillStyle='#fff1c8';
  if(index===0 && elapsed<1.6 && $('title').value) {
    const title=$('title').value;
    ctx.font='58px Georgia'; ctx.fillText(still?title:title.slice(0,Math.ceil((elapsed+.04)*title.length/Math.min(1,shot.len))),w/2,h*.46,w*.88);
  } else if(index===0 || shot.label!==shots[index-1]?.label || shot.time!==shots[index-1]?.time) {
    ctx.font='38px Georgia'; ctx.fillText(shot.label,w/2,h*.50,w*.85);
    ctx.font='bold 27px system-ui'; ctx.fillText(shot.time,w/2,h*.55,w*.85);
  }
  ctx.shadowBlur=0;
}
let previewId=0;
async function preview() {
  const id=++previewId,s=shots[selected];
  try {if(s)await seek(s.a,s.start);if(id===previewId && !busy)paint(s,selected,0,true);}
  catch {status('Preview frame unavailable. Try another source clip.');}
}
function render() {
  const s=shots[selected];
  $('details').hidden=!s;
  $('strip').replaceChildren(...shots.map((shot,i)=>{
    const b=button('',()=>{selected=i;render();},'shot'+(i===selected?' active':''));
    b.append(thumbnail(shot.a),String(i+1)+' · '+(shot.label||shot.a.name)); return b;
  }));
  $('total').textContent=shots.length?shots.length+' shots · '+seconds(shots.reduce((sum,x)=>sum+x.len,0)):'';
  if(s){
    $('label').value=s.label; $('clock').value=s.time;
    $('start').disabled=!s.a.video; $('start').max=Math.max(0,s.a.duration-s.len); $('start').value=s.start;
    $('length').min=Math.min(.25,s.a.duration); $('length').max=Math.min(30,s.a.duration); $('length').value=s.len;
    $('lengthValue').textContent=seconds(s.len); $('startValue').textContent=seconds(s.start);
    $('left').disabled=selected===0; $('right').disabled=selected===shots.length-1;
    const candidates=assets.filter(a=>a!==s.a && norm(s.a.group) && norm(a.group)===norm(s.a.group))
      .sort((a,b)=>Number(shots.some(x=>x.a===a))-Number(shots.some(x=>x.a===b)) || b.score-a.score).slice(0,3);
    $('alts').replaceChildren(...candidates.map(a=>{
      const swap=newShot(a,s.len);
      const row=document.createElement('div'); row.className='row';
      const audition=button('Preview '+a.name,()=>playSequence([{...swap,label:s.label,time:s.time}],false,true),'alt');
      audition.prepend(thumbnail(a));
      const use=button('Use',()=>{shots[selected]={...swap,label:s.label,time:s.time};render();});
      row.append(audition,use);return row;
    }));
    if(!candidates.length)$('alts').textContent='Add another clip with the same activity tag for a matching swap.';
  }
  setBusy(false); preview();
}
function move(delta){const i=selected+delta;[shots[selected],shots[i]]=[shots[i],shots[selected]];selected=i;render();}
$('left').onclick=()=>move(-1); $('right').onclick=()=>move(1);
for(const [id,key] of [['label','label'],['clock','time']]) $(id).oninput=()=>{shots[selected][key]=$(id).value;render();};
$('title').oninput=preview;
$('length').onchange=()=>{const s=shots[selected];s.len=Number($('length').value);s.start=Math.min(s.start,s.a.duration-s.len);render();};
$('start').onchange=()=>{shots[selected].start=Number($('start').value);render();};
$('draft').onclick=makeDraft; $('drop').onclick=()=>$('files').click();
$('files').onchange=e=>{addFiles(Array.from(e.target.files));e.target.value='';};
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('over');};
$('drop').ondragleave=()=>$('drop').classList.remove('over');
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');addFiles(Array.from(e.dataTransfer.files));};
function clickSound(audio,output,frequency) {
  const oscillator=audio.createOscillator(), gain=audio.createGain(), t=audio.currentTime;
  oscillator.type='triangle'; oscillator.frequency.setValueAtTime(frequency,t);
  oscillator.frequency.exponentialRampToValueAtTime(180,t+.032);
  gain.gain.setValueAtTime(.13,t); gain.gain.exponentialRampToValueAtTime(.001,t+.04);
  oscillator.connect(gain);gain.connect(output);oscillator.start(t);oscillator.stop(t+.05);
  oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
}
async function playSequence(sequence,save=false,audition=false) {
  if(busy)return;
  running=true;stop=false;setBusy(true);++previewId;
  $('play').textContent=save?'Cancel export':'Stop';
  let audio,stream,recorder,finished,current,failed=false;
  try {
    audio=new AudioContext(); await audio.resume();
    const output=save?audio.createMediaStreamDestination():audio.destination;
    if(save){
      stream=canvas.captureStream(30);
      output.stream.getAudioTracks().forEach(track=>stream.addTrack(track));
      const mime=['video/mp4','video/webm;codecs=vp9,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
      recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
      const chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      finished=new Promise(resolve=>{recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType}));});
    }
    status(save?'Exporting in real time. Keep this window in view.':audition?'Previewing replacement…':'Playing draft…');
    for(const [i,s] of sequence.entries()){
      if(stop)break;
      current=s.a.media;await seek(s.a,s.start);
      if(stop)break;
      if(s.a.video)await current.play();
      const index=audition?selected:i;
      paint(s,index,0);
      if(recorder?.state==='inactive')recorder.start();
      const began=performance.now();let last=-1;
      await new Promise(resolve=>{
        function frame(now){
          const t=(now-began)/1000;
          if(stop || t>=s.len){resolve();return;}
          paint(s,index,t);
          if(index===0 && $('title').value && t<Math.min(s.len,1)){
            const tick=Math.floor(t*10);
            if(last!==tick)clickSound(audio,output,750+(tick%3)*90);
            last=tick;
          }else if(last===-1 && (s.label||s.time) && (index===0 || s.label!==shots[index-1]?.label || s.time!==shots[index-1]?.time)){
            clickSound(audio,output,1400);last=0;
          }
          requestAnimationFrame(frame);
        }
        frame(began);
      });
      if(s.a.video)current.pause();
    }
  }catch(err){failed=true;status('Playback or export failed: '+err.message);}
  finally{
    if(current?.pause)current.pause();
    if(recorder?.state==='recording'){
      recorder.stop();const blob=await finished;
      if(!stop&&!failed && blob.size){
        const anchor=document.createElement('a');anchor.href=URL.createObjectURL(blob);
        anchor.download='uni-day-mini-vlog.'+(blob.type.includes('mp4')?'mp4':'webm');
        anchor.click();setTimeout(()=>URL.revokeObjectURL(anchor.href),60000);
      }
    }
    stream?.getTracks().forEach(track=>track.stop());if(audio)await audio.close();
    running=false;$('play').textContent='Play draft';setBusy(false);preview();
    if(!failed)status(stop?'Stopped.':save?'Export complete. Check your downloads.':'Preview complete.');
  }
}
$('play').onclick=()=>{if(running)stop=true;else playSequence(shots);};
$('export').onclick=()=>playSequence(shots,true);
render();
