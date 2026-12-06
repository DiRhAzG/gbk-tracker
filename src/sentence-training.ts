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
  const ink=Array.from({length:image.width},(_,x)=>{
   for(let dy=0;dy<height;dy++){
    const i=((y+dy)*image.width+x)*4;
    const scale=(image.data[i]*color[0]+image.data[i+1]*color[1]+image.data[i+2]*color[2])/(color.reduce((a,b)=>a+b*b,0)||1);
    const distance=Math.max(...color.map((v,c)=>Math.abs(image.data[i+c]-v*Math.min(1,scale))));
    if(image.data[i+3]>0 && scale>=threshold && distance<45)return true;
   }return false;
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
   if(ranges.length!==chars.length)throw Error(`Line ${row+1}: detected ${ranges.length} shapes for ${chars.length} characters. Adjust color/threshold or enter xStart:xEnd pairs to separate touching letters or join dotted characters.`);
  }
  ranges.forEach(([x,end],i)=>{if(!ink.slice(x,end).some(Boolean))throw Error('A character selection contains no text pixels.');result.push({char:chars[i],x,y,width:end-x,height});});
 });
 return result;
}
