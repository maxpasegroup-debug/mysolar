import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {musicDetector} from '../client/components/ui/vceo-music.js';
import {dancePose} from '../client/components/ui/vceo-dance.js';
import {musicFixture} from './helpers/music-fixture.mjs';

const rate=16000;
const silence=seconds=>new Float32Array(rate*seconds);
function listener() {
  const detect=musicDetector(rate);
  const changes=[];
  let time=0,active=false;
  function play(audio,blocked=false) {
    for (let i=0;i+640<=audio.length;i+=640) {
      const frame=audio.subarray(i,i+640);
      const rms=Math.sqrt(frame.reduce((sum,x)=>sum+x*x,0)/640);
      const result=detect(frame,rms,blocked);
      time+=40;
      if (Boolean(result)!==active) {
        active=Boolean(result);
        changes.push({time,period:result?.period});
      }
    }
  }
  return {play,changes};
}

test('voice mode picks up different tempos, holds through a break and ends exactly once',()=>{
  for (const bpm of [80,102,120,145,168]) {
    const {play,changes}=listener();
    play(silence(3));
    play(musicFixture(rate,bpm));
    play(silence(.8));
    play(musicFixture(rate,bpm));
    play(silence(6));
    assert.equal(changes.length,2,JSON.stringify({bpm,changes}));
    assert.ok(Math.abs(60000/bpm-changes[0].period)<35,JSON.stringify({bpm,changes}));
    assert.ok(changes[0].time<6800 && changes[1].time>=17000 && changes[1].time<=17400);
    assert.equal(changes[1].period,undefined);
  }
});

test('speech, steady tones, noise and the assistant’s own audio do not start a dance',async()=>{
  const {play,changes}=listener();
  const wav=await readFile(new URL('../client/public/assets/ummukulsu-welcome.wav',import.meta.url));
  const offset=wav.indexOf('data')+8;
  const speech=Float32Array.from({length:Math.floor((wav.length-offset)/3)},(_,i)=>
    wav.readInt16LE(offset+2*Math.floor(i*1.5))/32768);
  play(speech);
  play(speech);
  play(silence(2));
  play(speech.map((x,i)=>x+.04*Math.sin(i*2*Math.PI*50/rate)));
  play(silence(2));
  play(silence(6).map((_,i)=>.1*Math.sin(i*2*Math.PI*440/rate)));
  let seed=3;
  play(silence(6).map(()=>.2*((seed=seed*16807%2147483647)/2147483647-.5)));
  play(musicFixture(rate),true);
  play(silence(5));
  assert.deepEqual(changes,[]);
});

test('the dance alternates planted feet, has a hop and settles to the resting pose',()=>{
  const left=dancePose(.12,1),right=dancePose(1.12,1);
  assert.ok(left.left>.9 && !left.right && right.right>.9 && !right.left);
  assert.ok(left.arm<right.arm && left.reach<right.reach);
  assert.ok(dancePose(2.5,1).hop>.9);
  for (let i=0;i<8;i+=.125) {
    const pose=dancePose(i,1);
    assert.ok(pose.reach>=0 && pose.reach<.8 && pose.arm>=-8);
    const rest=dancePose(i,0);
    assert.ok(!rest.lean && !rest.left && !rest.right && !rest.reach && !rest.hop);
  }
});
