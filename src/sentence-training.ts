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
    // Partition words using their widest blank gaps, then merge disconnected
    // components into letters. Never invent a boundary through an ink stroke.
    const words=line.trim().split(/\s+/);
    const gaps=ranges.slice(0,-1).map((r,i)=>({index:i,width:ranges[i+1][0]-r[1]}));
    const separators=new Set(gaps.sort((a,b)=>b.width-a.width).slice(0,words.length-1).map(g=>g.index));
    const groups:number[][][]=[[]];
    ranges.forEach((r,i)=>{groups[groups.length-1].push(r);if(separators.has(i))groups.push([]);});
    if(groups.length!==words.length)throw Error(`Line ${row+1}: cannot locate the word spaces. Check text color, threshold, and crop.`);
    const aligned:number[][]=[];
    words.forEach((word,wi)=>{
     const parts=groups[wi],letters=Array.from(word);
     if(parts.length<letters.length)throw Error(`Line ${row+1}, word "${word}": touching strokes prevent a safe split. Adjust the ink threshold or supply character boundaries. No guessed glyphs were saved.`);
     const weight=(c:string)=>/[ilI!.,:;'|]/.test(c)?0.45:/[mwMW@]/.test(c)?1.4:1;
     const total=parts[parts.length-1][1]-parts[0][0];
     const unit=total/letters.reduce((n,c)=>n+weight(c),0);
     let states=new Map<number,{score:number,ranges:number[][]}>([[0,{score:0,ranges:[]}]]);
     for(let n=0;n<letters.length;n++){
      const next=new Map<number,{score:number,ranges:number[][]}>();
      for(const [start,state] of states)for(let end=start+1;end<=parts.length-(letters.length-n-1);end++){
       if(n===letters.length-1&&end!==parts.length)continue;
       const left=parts[start][0],right=parts[end-1][1],expected=unit*weight(letters[n]);
       // Large internal gaps are unlikely to belong to a single character.
       let gapPenalty=0;for(let k=start;k<end-1;k++)gapPenalty+=(parts[k+1][0]-parts[k][1])**2;
       const score=state.score+((right-left-expected)/Math.max(1,expected))**2+gapPenalty*.3;
       if(score<(next.get(end)?.score??Infinity))next.set(end,{score,ranges:[...state.ranges,[left,right]]});
      }
      states=next;
     }
     const best=states.get(parts.length);
     if(!best)throw Error(`Line ${row+1}: unable to align "${word}" safely.`);
     aligned.push(...best.ranges);
    });
    ranges=aligned;
   }
  }
  if(!edits.length) {
   // Strong ink locates glyphs, but faint antialiased edge pixels still belong
   // to them. Give each side one pixel without crossing the neighboring glyph.
   const tight=ranges.map(([left,right])=>{while(left<right-1&&!ink[left])left++;while(right>left+1&&!ink[right-1])right--;return [left,right];});
   ranges=tight.map(([left,right],i)=>{
    const min=i?Math.ceil((tight[i-1][1]+left)/2):0;
    const max=i+1<tight.length?Math.ceil((right+tight[i+1][0])/2):image.width;
    return [Math.max(min,left-1),Math.min(max,right+1)];
   });
  }
  ranges.forEach(([x,end],i)=>{if(!ink.slice(x,end).some(Boolean))throw Error('A character selection contains no text pixels.');result.push({char:chars[i],x,y,width:end-x,height});});
 });
 return result;
}

/** Find a usable ink mask without requiring a user to tune every capture. */
export function splitSentenceAdaptive(image: ImageData, text: string, color: number[], threshold: number,
 lineheight: number, boundaries = ''): {slices: GlyphSlice[], threshold: number} {
 if(boundaries.trim()) return {slices:splitSentence(image,text,color,threshold,lineheight,boundaries),threshold};
 const candidates=[threshold,...Array.from({length:10},(_,i)=>0.5+i*0.05)].filter((v,i,a)=>v>=0.1&&v<=1&&a.indexOf(v)===i);
 let original: unknown;
 for(const candidate of candidates){
  try{return {slices:splitSentence(image,text,color,candidate,lineheight),threshold:candidate};}
  catch(e){if(!original)original=e;if(!/touching|word spaces|no text|unable to align/.test(String(e)))throw e;}
 }
 throw original;
}
