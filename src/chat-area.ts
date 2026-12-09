import * as a1lib from 'alt1';
export function setupChatArea(setArea: (area: {x:number,y:number,width:number,height:number,bottom:number} | null) => void) {
 const root=document.createElement('details');root.className='font-training';root.style.margin='8px';
 root.innerHTML=`<summary>Chat area setup</summary><p>Capture the game, then drag around the chat area with stable frame details in the top-left and bottom-right 24-pixel corners. Avoid changing text in those corners. Corner images are saved and searched on every capture, so the area can move or resize.</p><button id="ca-capture">Capture game</button><canvas id="ca-image" style="max-width:100%;touch-action:none"></canvas><label>Bottom line anchor from crop bottom (pixels)<input id="ca-bottom" type="number" min="0" value="12"></label><p>The reader adds the font profile's baseline offset to this anchor. Adjust if lines are vertically misaligned.</p><button id="ca-save">Save corner images</button><button id="ca-auto">Use automatic detection</button><p id="ca-status" role="status"></p>`;
 document.body.insertBefore(root,document.getElementById('errors'));
 const canvas=root.querySelector<HTMLCanvasElement>('#ca-image')!,ctx=canvas.getContext('2d')!,status=root.querySelector('#ca-status')!;
 let pixels:ImageData|null=null,origin={x:0,y:0},start:{x:number,y:number}|null=null,area:{x:number,y:number,width:number,height:number}|null=null;
 const point=(e:PointerEvent)=>{const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(canvas.width-1,Math.floor((e.clientX-r.left)*canvas.width/r.width))),y:Math.max(0,Math.min(canvas.height-1,Math.floor((e.clientY-r.top)*canvas.height/r.height)))};};
 root.querySelector('#ca-capture')!.addEventListener('click',()=>{try{if(!window.alt1)throw Error('Open in Alt1 to capture the game.');const img=a1lib.captureHoldFullRs();pixels=img.toData();origin={x:img.x,y:img.y};canvas.width=pixels.width;canvas.height=pixels.height;ctx.putImageData(pixels,0,0);area=null;status.textContent='Drag around the chat text.';}catch(e){status.textContent=String(e);}});
 canvas.onpointerdown=e=>{if(!pixels)return;start=point(e);canvas.setPointerCapture(e.pointerId);};
 const updateSelection=(e:PointerEvent)=>{
  if(!start||!pixels)return;
  const end=point(e);
  area={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.abs(start.x-end.x)+1,height:Math.abs(start.y-end.y)+1};
  ctx.putImageData(pixels,0,0);ctx.fillStyle='rgba(255,153,0,.12)';ctx.fillRect(area.x,area.y,area.width,area.height);
  ctx.strokeStyle='#ff9900';ctx.strokeRect(area.x,area.y,area.width,area.height);status.textContent=JSON.stringify(area);
 };
 canvas.onpointermove=updateSelection;
 canvas.onpointerup=e=>{updateSelection(e);start=null;};
 canvas.onpointercancel=()=>{start=null;};
 root.querySelector('#ca-save')!.addEventListener('click',()=>{try{if(!area)throw Error('Capture and select the chat text first.');setArea({...area,x:area.x+origin.x,y:area.y+origin.y,bottom:Number(root.querySelector<HTMLInputElement>('#ca-bottom')!.value)});status.textContent='Corner images saved. The reader searches for both corners each capture; no screen coordinates are saved.';}catch(e){status.textContent=String(e);}});
 root.querySelector('#ca-auto')!.addEventListener('click',()=>{try{setArea(null);status.textContent='Automatic detection enabled.';}catch(e){status.textContent=String(e);}});
}
