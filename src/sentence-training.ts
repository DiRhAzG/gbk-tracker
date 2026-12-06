export interface GlyphSlice {char: string; x: number; y: number; width: number; height: number;}
export function splitSentence(image: ImageData, text: string, color: number[], threshold: number,
 lineheight: number, boundaries = ''): GlyphSlice[] {
 const lines = text.replace(/\r/g,'').split('\n');
 if (!text.trim()) throw Error('Type the exact text in the selected area.');
 if (lines.length > 1 && (!Number.isInteger(lineheight) || lineheight < 1 || image.height < (lines.length-1)*lineheight+1)) throw Error('Crop height and line height do not fit the typed lines.');
 const height = lines.length === 1 ? image.height : Math.min(lineheight, image.height-(lines.length-1)*lineheight);
 if(height>100)throw Error('Select text lines under 100 pixels high.');
 const edits=boundaries.trim()?boundaries.trim().split('\n'):[];
 if(edits.length && edits.length!==lines.length)throw Error('Provide one boundary row per text line.');
 const result:GlyphSlice[]=[];
 lines.forEach((line,row)=>{
  const chars=Array.from(line).filter(c=>! /\s/.test(c));
  if(!chars.length)throw Error('Remove empty text lines.');
  const y=row*lineheight;
  const density = new Array(image.width).fill(0);
  const ink=Array.from({length:image.width},(_,x)=>{
   for(let dy=0;dy<height;dy++){
    const i=((y+dy)*image.width+x)*4;
    const scale=(image.data[i]*color[0]+image.data[i+1]*color[1]+image.data[i+2]*color[2])/(color.reduce((a,b)=>a+b*b,0)||1);
    const distance=Math.max(...color.map((v,c)=>Math.abs(image.data[i+c]-v*Math.min(1,scale))));
    if(image.data[i+3]>0 && scale>=threshold && distance<45)density[x]++;
   }return density[x]>0;
  });
  let ranges:number[][]=[];
  if(edits.length){
   ranges=edits[row].split(',').map(pair=>pair.trim().split(':').map(Number));
   if(ranges.length!==chars.length || ranges.some((r,i)=>r.length!==2||!r.every(Number.isInteger)||r[0]<0||r[1]<=r[0]||r[1]>image.width||(i>0&&r[0]<ranges[i-1][1])))throw Error('Use one xStart:xEnd pair per non-space character, in order.');
  }else{
   let start=-1;
   for(let x=0;x<=image.width;x++){
    if(ink[x]&&start<0)start=x;
    if(!ink[x]&&start>=0){ranges.push([start,x]);start=-1;}
   }
   if(ranges.length!==chars.length) {
    if(!ranges.length)throw Error(`Line ${row+1}: no text found. Click a solid text pixel to sample its color first.`);
    // Align labeled characters to the image rather than treating every connected
    // column run as a letter. Dots and broken strokes can create extra runs.
    const first=ranges[0][0],last=ranges[ranges.length-1][1];
    const tokens=Array.from(line.trim());
    const weight=(c:string)=> /\s/.test(c)?0.55:/[ilI!.,:;'|]/.test(c)?0.45:/[mwMW@]/.test(c)?1.4:1;
    const unit=(last-first)/tokens.reduce((n,c)=>n+weight(c),0);
    const costs=new Map<number,{score:number, cuts:number[]}>();
    costs.set(first,{score:0,cuts:[first]});
    let previous=costs;
    for(let t=0;t<tokens.length;t++){
     const next=new Map<number,{score:number,cuts:number[]}>();
     const expected=unit*weight(tokens[t]);
     for(const [start,state] of previous){
      const min=Math.max(1,Math.floor(expected*0.35));
      const max=Math.max(min,Math.ceil(expected*2));
      for(let end=start+min;end<=Math.min(last,start+max);end++){
       if(t===tokens.length-1 && end!==last)continue;
       if(last-end<tokens.length-t-1)continue;
       const hasInk=ink.slice(start,end).some(Boolean);
       const space=/\s/.test(tokens[t]);
       if(!space&&!hasInk)continue;
       const cut=end<last ? Math.min(density[end-1],density[end])*2 : 0;
       const score=state.score+((end-start-expected)/Math.max(expected,1))**2+cut+(space&&hasInk?4:0);
       if(score<(next.get(end)?.score??Infinity))next.set(end,{score,cuts:[...state.cuts,end]});
      }
     }
     previous=next;
    }
    const best=previous.get(last);
    if(!best)throw Error(`Line ${row+1}: could not align the typed text. Check the crop and transcription or enter boundaries.`);
    ranges=[];
    tokens.forEach((c,i)=>{if(!/\s/.test(c))ranges.push([best.cuts[i],best.cuts[i+1]]);});
   }
  }
  ranges.forEach(([x,end],i)=>{if(!edits.length){while(x<end-1&&!ink[x])x++;while(end>x+1&&!ink[end-1])end--;}if(!ink.slice(x,end).some(Boolean))throw Error('A character selection contains no text pixels.');result.push({char:chars[i],x,y,width:end-x,height});});
 });
 return result;
}
