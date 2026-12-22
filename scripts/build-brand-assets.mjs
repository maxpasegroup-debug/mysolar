// Render browser and install icons from the same artwork used by the website.
import sharp from 'sharp';
import {copyFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const asset=name=>fileURLToPath(new URL('../client/public/assets/'+name,import.meta.url));
// Keep older public URLs working for cached pages.
const wordmark=sharp(asset('my-solar-header.svg'),{density:144});
await wordmark.clone().resize(1043).webp({lossless:true}).toFile(asset('my-solar-logo.webp'));
await wordmark.png().toFile(asset('my-solar-solutions-logo.png'));
await copyFile(asset('my-solar-icon.svg'),asset('app-mark.svg'));

const symbol=sharp(asset('my-solar-icon.svg'),{density:144});
const background='#103D25';
function square(size){
  return symbol.clone().resize(size,size);
}
await square(192).png().toFile(asset('app-mark.png'));
for(const [size,filename] of [[180,'apple-touch-icon.png'],[192,'app-192.png'],[512,'app-512.png']]){
  // Inset the maskable artwork so a circular launcher mask preserves both peaks.
  const inner=Math.round(size*(size===512 ? 0.8 : 1));
  const icon=await square(inner).png().toBuffer();
  await sharp({create:{width:size,height:size,channels:3,background}})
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
