// Run with Node after replacing the original 2172 × 724 MY SOLAR logo.
import sharp from 'sharp';
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const asset=name=>fileURLToPath(new URL('../client/public/assets/'+name,import.meta.url));
const source=sharp(asset('my-solar-solutions-logo.png'));
await source.clone().resize(648).webp({quality:94}).toFile(asset('my-solar-logo.webp'));

// The first 850 pixels contain the house and sun, before the lettering.
// Keep a clear margin around this symbol on square app icons.
const symbol=source.clone().extract({left:0,top:0,width:850,height:724});
const transparent={r:0,g:0,b:0,alpha:0};
function square(size){
  return symbol.clone().resize(size,size,{fit:'contain',background:transparent});
}
await square(192).png().toFile(asset('app-mark.png'));
for(const [size,filename] of [[180,'apple-touch-icon.png'],[192,'app-192.png'],[512,'app-512.png']]){
  const inner=Math.round(size*(size===512 ? 0.8 : 0.94));
  const icon=await square(inner).png().toBuffer();
  await sharp({create:{width:size,height:size,channels:3,background:'#ffffff'}})
    .composite([{input:icon,gravity:'centre'}]).png().toFile(asset(filename));
}

// ICO directory followed by one PNG per browser size.
const sizes=[16,32,48];
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);
header.writeUInt16LE(sizes.length,4);
const images=[];
let offset=header.length;
for(const [index,size] of sizes.entries()){
  const png=await square(size).png().toBuffer();
  const entry=6+index*16;
  header[entry]=header[entry+1]=size;
  header.writeUInt16LE(1,entry+4);
  header.writeUInt16LE(32,entry+6);
  header.writeUInt32LE(png.length,entry+8);
  header.writeUInt32LE(offset,entry+12);
  images.push(png);
  offset+=png.length;
}
await writeFile(asset('../favicon.ico'),Buffer.concat([header,...images]));
