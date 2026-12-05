import * as OCR from 'alt1/ocr';
import { FontProfile, bundledProfiles, profiles, storeProfile, validateProfile } from './font-profiles';
export function setupFontTraining(capture: () => ImageData | null, apply: (p: FontProfile | null) => void) {
 const root = document.createElement('details'); root.style.margin = '8px'; root.className = 'font-training';
 root.innerHTML = `<summary>Font training</summary>
 <p>Capture chat or load a PNG. Drag around one character at a time, including its normal advance width. Use characters from the same font size and keep the same top/bottom alignment. Samples stay on this device.</p>
 <button id="ft-capture">Capture chat</button><label>Load PNG <input id="ft-image" type="file" accept="image/png"></label>
 <canvas id="ft-canvas" style="max-width:100%;background:#000;touch-action:none"></canvas>
 <p id="ft-selection">Drag to select a glyph. Click a text pixel to sample its color.</p>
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
 const action = (id:string, fn:()=>void|Promise<void>) => get(id).addEventListener('click',()=>{Promise.resolve().then(fn).catch(e=>status(String(e.message||e)));});
 const draw=()=>{if(!source)return;ctx.putImageData(source,0,0);if(selection){ctx.strokeStyle='#ff9900';ctx.strokeRect(selection.x+.5,selection.y+.5,selection.w,selection.h);}};
 const load=(data:ImageData)=>{source=data;canvas.width=data.width;canvas.height=data.height;selection=null;draw();status('Image loaded. Select a character.');};
 action('capture',()=>{const data=capture();if(!data)throw Error('No chat capture available yet. Load a PNG instead.');load(data);});
 input('image').addEventListener('change',async()=>{try{const f=input('image').files?.[0];if(!f)return;if(f.size>5e6)throw Error('PNG must be under 5 MB.');const url=URL.createObjectURL(f);try{const img=new Image();img.src=url;await img.decode();if(img.width>4096||img.height>4096)throw Error('Image too large.');canvas.width=img.width;canvas.height=img.height;ctx.drawImage(img,0,0);load(ctx.getImageData(0,0,img.width,img.height));}finally{URL.revokeObjectURL(url);}}catch(e){status(String(e));}});
 let start:{x:number,y:number}|null=null;
 const point=(e:PointerEvent)=>{const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(canvas.width-1,Math.floor((e.clientX-r.left)*canvas.width/r.width))),y:Math.max(0,Math.min(canvas.height-1,Math.floor((e.clientY-r.top)*canvas.height/r.height)))};};
 canvas.onpointerdown=e=>{start=point(e);canvas.setPointerCapture(e.pointerId);};
 canvas.onpointerup=e=>{if(!start||!source)return;const end=point(e);if(end.x===start.x&&end.y===start.y){const i=(end.y*source.width+end.x)*4;input('color').value='#'+Array.from(source.data.slice(i,i+3)).map(n=>n.toString(16).padStart(2,'0')).join('');}else{selection={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x)+1,h:Math.abs(end.y-start.y)+1};get('selection').textContent=JSON.stringify(selection);draw();}start=null;};
 const crop=()=>{if(!source||!selection)throw Error('Select a crop first.');ctx.putImageData(source,0,0);const d=ctx.getImageData(selection.x,selection.y,selection.w,selection.h);draw();return d;};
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
