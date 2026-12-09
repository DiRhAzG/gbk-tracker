const fs=require('fs'),vm=require('vm'),ts=require('typescript'),sharp=require('sharp'),assert=require('assert');
const api={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/sentence-training.ts','utf8'),{compilerOptions:{module:1,target:7}}).outputText,{exports:api});
(async()=>{
 const {data,info}=await sharp('tests/fixtures/scavenging-chat.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const image={width:info.width,height:info.height,data};
 const text='Your Scavenging perk adds:';
 const result=api.splitSentenceAdaptive(image,text,[255,255,255],.5,16);
 assert.equal(result.slices.map(g=>g.char).join(''),text.replace(/ /g,''));
 const expected=[[2,9],[10,16],[17,23],[25,29],[33,38],[40,45],[46,51],[52,58],[59,65],[66,72],[74,80],[82,83],[85,91],[93,99],[104,110],[112,118],[119,123],[124,129],[133,138],[140,146],[148,154],[156,161],[162,164]];
 result.slices.forEach((g,i)=>{
  assert(g.x<=expected[i][0]&&g.x+g.width>=expected[i][1],`Clipped core strokes for ${g.char}`);
  assert(g.x>=0&&g.x+g.width<=image.width);
  if(i)assert(g.x>=result.slices[i-1].x+result.slices[i-1].width,'Overlapping glyphs');
 });
 const manual=result.slices.map(g=>`${g.x}:${g.x+g.width}`).join(',');
 const again=api.splitSentence(image,text,[255,255,255],result.threshold,16,manual);
 assert.equal(JSON.stringify(again),JSON.stringify(result.slices));
 console.log('Passed real chat fixture: 23 labels, core stroke coverage, non-overlap, bounds, and manual-boundary round trip.');
})().catch(e=>{console.error(e);process.exitCode=1});
