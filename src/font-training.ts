import { splitSentence, splitSentenceAdaptive } from './sentence-training';
import * as OCR from 'alt1/ocr';
import { FontProfile, bundledProfiles, profiles, storeProfile, validateProfile } from './font-profiles';
export function setupFontTraining(capture: () => ImageData | null, apply: (p: FontProfile | null) => void) {
 const root = document.createElement('details'); root.style.margin = '8px'; root.className = 'font-training';
 root.innerHTML = `<summary>Font training</summary>
 <p>Capture chat or load a PNG. Drag around a sentence or text area, then type exactly what it says below. Use a new line for each image line. Use characters from the same font size and keep the same top/bottom alignment. Samples stay on this device.</p>
 <button id="ft-capture">Capture chat</button><label>Load PNG <input id="ft-image" type="file" accept="image/png"></label>
 <label>Image zoom <select id="ft-zoom"><option value="1">1x</option><option value="2">2x</option><option value="3">3x</option><option value="4" selected>4x</option><option value="6">6x</option><option value="8">8x</option></select></label>
 <label><input id="ft-grid" type="checkbox" checked> Pixel grid</label>
 <div style="overflow:auto;max-height:420px"><canvas id="ft-canvas" style="max-width:none;background:#000;touch-action:none"></canvas></div>
 <p id="ft-selection">Drag to select a glyph. Click a text pixel to sample its color.</p>
 <label>Selected text <textarea id="ft-text" rows="3" style="width:100%" placeholder="Type the selected text exactly, including punctuation"></textarea></label>
 <label>Character boundaries (optional, one row per line)<textarea id="ft-boundaries" rows="2" style="width:100%" placeholder="0:7, 8:14, 15:22 (one pair per non-space character)"></textarea></label>
 <button id="ft-split" type="button">Preview sentence splits</button><button id="ft-save-sentence" type="button">Save sentence glyphs</button><p id="ft-preview-status" role="status" aria-live="polite"></p><div style="overflow:auto;max-height:260px"><canvas id="ft-preview" hidden style="image-rendering:pixelated;max-width:none"></canvas></div><p id="ft-splits"></p>
 <p>Drag a cyan edge in the enlarged preview to correct a split. Corrections update the boundary fields and are used when saving.</p>
 <label>Character <input id="ft-char" maxlength="1" size="2"></label><button id="ft-add">Save glyph</button><button id="ft-reset">Clear training</button>
 <p id="ft-glyphs"></p><label>Text color <input id="ft-color" type="color" value="#99ff99"></label>
 <label>Ink threshold <input id="ft-threshold" type="number" min="0.1" max="1" step="0.05" value="0.5"></label>
 <label>Name <input id="ft-name" value="Custom chat font"></label>
 <label>Baseline from crop top <input id="ft-base" type="number" value="10" min="0" max="99"></label>
 <label>Line height <input id="ft-line" type="number" value="16" min="5" max="100"></label>
 <label>Reader baseline offset <input id="ft-dy" type="number" value="-3" min="-100" max="100"></label>
 <label>Space width <input id="ft-space" type="number" value="3" min="1" max="100"></label>
 <button id="ft-build">Build and save profile</button>
 <label>Profile <select id="ft-profiles"></select></label><button id="ft-apply">Use profile</button><button id="ft-default">Use Alt1 default</button>
 <button id="ft-export">Export profile</button><label>Import profile <input id="ft-import" type="file" accept="application/json,.json"></label>
 <p>To test, select a complete text line, then choose Test crop. Testing never triggers attacks.</p><button id="ft-test">Test crop</button>
 <p id="ft-status" role="status"></p>`;
 document.body.insertBefore(root, document.getElementById('errors'));
 const get = <T extends HTMLElement>(id: string) => root.querySelector<T>('#ft-'+id)!;
 const input = (id: string) => get<HTMLInputElement>(id);
 const num = (id: string) => Number(input(id).value);
 const status = (s: string) => {get('status').textContent=s;};
 const canvas = get<HTMLCanvasElement>('canvas'), ctx = canvas.getContext('2d')!;
 let source: ImageData | null = null, selection: {x:number,y:number,w:number,h:number} | null = null;
 const glyphs = new Map<string,ImageData>();
 const refresh = () => { const select=get<HTMLSelectElement>('profiles'); select.replaceChildren(); for(const p of profiles()) {const o=document.createElement('option');o.value=p.id;o.textContent=p.name;select.append(o);} };
 const selected = () => {const p=profiles().find(p=>p.id===get<HTMLSelectElement>('profiles').value);if(!p)throw Error('Build or import a profile first.');return p;};
 const action = (id:string, fn:()=>void|Promise<void>) => get(id).addEventListener('click',()=>{
  const nearby = id === 'split' || id === 'save-sentence' ? get('preview-status') : null;
  if (nearby) nearby.textContent = 'Processing selected text...';
  Promise.resolve().then(fn).then(()=>{if(nearby)nearby.textContent=get('status').textContent;}).catch(e=>{
   const message=String(e.message||e); status(message);
   if(nearby){nearby.textContent=message;nearby.style.color='#ffaaaa';}
  });
 });
 const zoomValue=()=>Number(get<HTMLSelectElement>('zoom').value);
 const originalCanvas=()=>{const c=document.createElement('canvas');c.width=source!.width;c.height=source!.height;c.getContext('2d')!.putImageData(source!,0,0);return c;};
 const draw=()=>{
  if(!source)return;
  const z=zoomValue();canvas.width=source.width*z;canvas.height=source.height*z;
  ctx.imageSmoothingEnabled=false;ctx.drawImage(originalCanvas(),0,0,canvas.width,canvas.height);
  if(input('grid').checked&&z>=3){ctx.strokeStyle='rgba(180,180,180,.3)';ctx.lineWidth=1;ctx.beginPath();for(let x=0;x<=source.width;x++){ctx.moveTo(x*z+.5,0);ctx.lineTo(x*z+.5,canvas.height);}for(let y=0;y<=source.height;y++){ctx.moveTo(0,y*z+.5);ctx.lineTo(canvas.width,y*z+.5);}ctx.stroke();}
  if(selection){ctx.strokeStyle='#ff9900';ctx.lineWidth=2;ctx.fillStyle='rgba(255,153,0,.12)';ctx.fillRect(selection.x*z,selection.y*z,selection.w*z,selection.h*z);ctx.strokeRect(selection.x*z,selection.y*z,selection.w*z,selection.h*z);}
 };
 get('zoom').addEventListener('change',draw);input('grid').addEventListener('change',draw);
 const load=(data:ImageData)=>{get<HTMLTextAreaElement>('boundaries').value='';get<HTMLCanvasElement>('preview').hidden=true;source=data;canvas.width=data.width;canvas.height=data.height;selection=null;draw();status('Image loaded. Select a sentence or character.');};
 action('capture',()=>{const data=capture();if(!data)throw Error('No chat capture available yet. Load a PNG instead.');load(data);});
 input('image').addEventListener('change',async()=>{try{const f=input('image').files?.[0];if(!f)return;if(f.size>5e6)throw Error('PNG must be under 5 MB.');const url=URL.createObjectURL(f);try{const img=new Image();img.src=url;await img.decode();if(img.width>4096||img.height>4096)throw Error('Image too large.');const temp=document.createElement("canvas");temp.width=img.width;temp.height=img.height;const tc=temp.getContext("2d")!;tc.drawImage(img,0,0);load(tc.getImageData(0,0,img.width,img.height));}finally{URL.revokeObjectURL(url);}}catch(e){status(String(e));}});
 let start:{x:number,y:number}|null=null;
 const point=(e:PointerEvent)=>{const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min((source?.width||1)-1,Math.floor((e.clientX-r.left)*(source?.width||1)/r.width))),y:Math.max(0,Math.min((source?.height||1)-1,Math.floor((e.clientY-r.top)*(source?.height||1)/r.height)))};};
 canvas.onpointerdown=e=>{if(!source)return;start=point(e);canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{
  if(!start||!source)return;
  const end=point(e);
  // A stationary click remains available for sampling the text color.
  if(end.x===start.x&&end.y===start.y)return;
  selection={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x)+1,h:Math.abs(end.y-start.y)+1};
  get('selection').textContent=JSON.stringify(selection);
  get<HTMLTextAreaElement>('boundaries').value='';get<HTMLCanvasElement>('preview').hidden=true;
  draw();
 };
 canvas.onpointercancel=()=>{start=null;draw();};
 canvas.onpointerup=e=>{if(!start||!source)return;const end=point(e);if(end.x===start.x&&end.y===start.y){const i=(end.y*source.width+end.x)*4;input('color').value='#'+Array.from(source.data.slice(i,i+3)).map(n=>n.toString(16).padStart(2,'0')).join('');}else{selection={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x)+1,h:Math.abs(end.y-start.y)+1};get('selection').textContent=JSON.stringify(selection);get<HTMLTextAreaElement>('boundaries').value='';get<HTMLCanvasElement>('preview').hidden=true;draw();}start=null;};
 const crop=()=>{if(!source||!selection)throw Error('Select a crop first.');const d=originalCanvas().getContext("2d")!.getImageData(selection.x,selection.y,selection.w,selection.h);draw();return d;};
 let previewSlices: ReturnType<typeof splitSentence> = [];
 let previewData: ImageData | null = null;
 const repaintPreview=()=>{
  if(!previewData)return;
  const p=get<HTMLCanvasElement>('preview'),pc=p.getContext('2d')!;
  const temp=document.createElement('canvas');temp.width=previewData.width;temp.height=previewData.height;temp.getContext('2d')!.putImageData(previewData,0,0);
  pc.imageSmoothingEnabled=false;pc.clearRect(0,0,p.width,p.height);pc.drawImage(temp,0,0,p.width,p.height);pc.strokeStyle='#00ffff';
  for(const g of previewSlices)pc.strokeRect(g.x*3+.5,g.y*3+.5,g.width*3,g.height*3);
 };
 const previewCanvas=get<HTMLCanvasElement>('preview');
 let edge: {index:number,right:boolean}|null=null;
 previewCanvas.onpointerdown=e=>{
  edge=null;
  const r=previewCanvas.getBoundingClientRect(),x=(e.clientX-r.left)*previewCanvas.width/r.width/3,y=(e.clientY-r.top)*previewCanvas.height/r.height/3;
  let distance=3;
  previewSlices.forEach((g,index)=>{if(y<g.y||y>g.y+g.height)return;for(const right of [false,true]){const d=Math.abs(x-(g.x+(right?g.width:0)));if(d<distance){distance=d;edge={index,right};}}});
  if(edge)previewCanvas.setPointerCapture(e.pointerId);
 };
 previewCanvas.onpointermove=e=>{
  if(!edge||!previewData)return;
  const r=previewCanvas.getBoundingClientRect(),x=Math.round((e.clientX-r.left)*previewCanvas.width/r.width/3),g=previewSlices[edge.index];
  const previous=previewSlices[edge.index-1],next=previewSlices[edge.index+1];
  if(edge.right)g.width=Math.max(1,Math.min(next?.y===g.y?next.x:previewData.width,x)-g.x);
  else{const end=g.x+g.width;g.x=Math.max(previous?.y===g.y?previous.x+previous.width:0,Math.min(end-1,x));g.width=end-g.x;}
  const rows=new Map<number,string[]>();for(const s of previewSlices){if(!rows.has(s.y))rows.set(s.y,[]);rows.get(s.y)!.push(`${s.x}:${s.x+s.width}`);}
  get<HTMLTextAreaElement>('boundaries').value=Array.from(rows.values()).map(r=>r.join(', ')).join('\n');
  get('splits').textContent=previewSlices.map(g=>`${g.char}: ${g.x}:${g.x+g.width}`).join(' | ');repaintPreview();
 };
 previewCanvas.onpointerup=()=>{edge=null;};previewCanvas.onpointercancel=()=>{edge=null;};
 const sentence = () => {
  const data=crop(),text=get<HTMLTextAreaElement>('text').value;
  const color=input('color').value.match(/\w\w/g)!.map(h=>parseInt(h,16));
  const result=splitSentenceAdaptive(data,text,color,num('threshold'),num('line'),get<HTMLTextAreaElement>('boundaries').value);
  input('threshold').value=String(result.threshold);
  return {data,slices:result.slices};
 };
 action('split',()=>{
  get<HTMLCanvasElement>('preview').hidden=true;
  get('splits').textContent='';
  get('preview-status').style.color='';
  const {data,slices}=sentence();previewData=data;previewSlices=slices;draw();
  const preview=get<HTMLCanvasElement>('preview');
  const zoom=3;
  preview.width=data.width*zoom;preview.height=data.height*zoom;
  const offscreen=document.createElement('canvas');offscreen.width=data.width;offscreen.height=data.height;
  offscreen.getContext('2d')!.putImageData(data,0,0);
  const pc=preview.getContext('2d')!;pc.imageSmoothingEnabled=false;pc.drawImage(offscreen,0,0,preview.width,preview.height);
  pc.strokeStyle='#00ffff';
  for(const g of slices)pc.strokeRect(g.x*zoom+.5,g.y*zoom+.5,g.width*zoom,g.height*zoom);
  preview.hidden=false;
  ctx.strokeStyle='#00ffff';
  for(const g of slices)ctx.strokeRect((selection!.x+g.x)*zoomValue(),(selection!.y+g.y)*zoomValue(),g.width*zoomValue(),g.height*zoomValue());
  get('splits').textContent=slices.map(g=>`${g.char}: ${g.x}:${g.x+g.width}`).join(' | ');
  status(`Preview ready: ${slices.length} characters, ink threshold ${num('threshold').toFixed(2)}. Review the enlarged cyan boxes below, then save sentence glyphs.`);
 });
 action('save-sentence',()=>{
  const {data,slices}=sentence();
  if(glyphs.size && slices.some(g=>g.height!==glyphs.values().next().value.height))throw Error('Crop height must match existing glyphs. Clear training or adjust the crop.');
  const pending=new Map<string,ImageData>();
  for(const g of slices){
   if(g.width>100)throw Error('A glyph is over 100 pixels wide. Check boundaries.');
   const d=new ImageData(g.width,g.height);
   for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++)for(let c=0;c<4;c++)d.data[(y*g.width+x)*4+c]=data.data[((g.y+y)*data.width+g.x+x)*4+c];
   if(!pending.has(g.char))pending.set(g.char,d);
  }
  pending.forEach((d,c)=>glyphs.set(c,d));
  get('glyphs').textContent='Trained: '+Array.from(glyphs.keys()).join(' ');
  status(`Saved ${pending.size} distinct characters from ${slices.length} character samples. Build and test the profile next.`);
 });
 action('add',()=>{const ch=input('char').value;if(ch.length!==1||ch===' ')throw Error('Enter one non-space character.');const d=crop();if(d.width>100||d.height>100)throw Error('Select a single glyph, under 100 pixels.');if(glyphs.size&&d.height!==glyphs.values().next().value.height)throw Error('All glyph crops must have the same height and alignment.');glyphs.set(ch,d);get('glyphs').textContent='Trained: '+Array.from(glyphs.keys()).join(' ');});
 action('reset',()=>{glyphs.clear();get('glyphs').textContent='';status('Training cleared. Saved profiles remain.');});
 action('build',()=>{
 if(!glyphs.size)throw Error('Save glyphs first.');
 const color=input('color').value.match(/\w\w/g)!.map(h=>parseInt(h,16)) as [number,number,number];
 const height=glyphs.values().next().value.height;
 if(num('base')<0||num('base')>=height)throw Error('Baseline must be inside the glyph crop.');
 const width=Array.from(glyphs.values()).reduce((n,g)=>n+g.width+1,0);
 const strip=new ImageData(width,height+1);let offset=0;
 for(const g of glyphs.values()){
  for(let y=0;y<height;y++)for(let x=0;x<g.width;x++){
   const i=(y*g.width+x)*4,j=(y*width+offset+x)*4;
   const strength=Math.max(0,Math.min(1,(g.data[i]*color[0]+g.data[i+1]*color[1]+g.data[i+2]*color[2])/(color[0]**2+color[1]**2+color[2]**2||1)));
   strip.data[j]=Math.round(strength*255);strip.data[j+3]=255;
  }
  for(let x=0;x<g.width;x++){const j=(height*width+offset+x)*4;strip.data[j]=255;strip.data[j+3]=255;}offset+=g.width+1;
 }
 const font=OCR.generateFont(strip,Array.from(glyphs.keys()).join(""),",.;:!",{},num("base"),num("space"),num("threshold"),false);
 if(font.chars.some(c=>!c.pixels.length))throw Error('Some glyphs have no ink. Check text color and threshold.');
 const p:FontProfile={version:1,id:'custom-'+Date.now(),name:input('name').value.trim()||'Custom',lineheight:num('line'),dy:num('dy'),color,font};
 storeProfile(p);refresh();get<HTMLSelectElement>('profiles').value=p.id;status('Saved. Test a text line before using this profile.');
 });
 action('apply',()=>{const p=selected();apply(p);localStorage.setItem('gbk.activeFont.v1',p.id);status('Using '+p.name);});
 action('default',()=>{apply(null);localStorage.setItem('gbk.activeFont.v1','alt1-default');status('Using Alt1 default.');});
 action('export',()=>{const p=selected();const url=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='gbk-font-profile.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 input('import').addEventListener('change',async()=>{try{const f=input('import').files?.[0];if(!f)return;if(f.size>2e6)throw Error('Profile too large.');const p=JSON.parse(await f.text());validateProfile(p);storeProfile(p);refresh();get<HTMLSelectElement>('profiles').value=p.id;status('Imported '+p.name);}catch(e){status(String(e));}});
 action('test',()=>{const p=selected(),data=crop();const out=OCR.findReadLine(data,p.font,[p.color],0,p.font.basey,data.width,1);status('Read: '+(out.text||'(no text)'));});
 refresh();const savedId=localStorage.getItem('gbk.activeFont.v1');const active=profiles().find(p=>p.id===savedId) || (savedId==='alt1-default'?null:bundledProfiles[0]);if(active){apply(active);get<HTMLSelectElement>('profiles').value=active.id;}
}
