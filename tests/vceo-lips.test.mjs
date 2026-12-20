import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {wavMouth,mouthPath,speechMotion} from '../client/components/ui/vceo-lips.js';
import {flowerPose} from '../client/components/ui/vceo-flower.js';

const voice=readFileSync(new URL('../client/public/assets/ummukulsu-welcome.wav',import.meta.url));
const buffer=voice.buffer.slice(voice.byteOffset,voice.byteOffset+voice.byteLength);

test('mouth follows voice energy at the playback cursor, including seeking and silence',()=>{
  const pose=wavMouth(buffer);
  const frames=Array.from({length:100},(_,i)=>pose(i*.04));
  assert.ok(frames.some(f=>f.open>.8));
  assert.ok(frames.some(f=>f.round>.6));
  assert.ok(frames.every(f=>f.open>=0 && f.open<=1 && f.round>=0 && f.round<=1));
  assert.deepEqual(pose(20),{open:0,round:0});
  assert.deepEqual(pose(.4),frames[10]);
  const quiet=buffer.slice(0);
  new Uint8Array(quiet,44).fill(0);
  assert.deepEqual(wavMouth(quiet)(.2),{open:0,round:0});
  assert.deepEqual(wavMouth(new ArrayBuffer(12))(0),{open:0,round:0});
});

test('lip shapes distinguish a rounded vowel from a bright consonant at the same volume',()=>{
  const wav=buffer.slice(0);
  const samples=new Int16Array(wav,44);
  const rate=new DataView(wav).getUint32(24,true);
  function tone(frequency){
    for(let i=0;i<rate;i++) samples[i]=8000*Math.sin(2*Math.PI*i*frequency/rate);
    return wavMouth(wav)(.1);
  }
  const low=tone(420),high=tone(4400);
  assert.ok(low.round>high.round && low.open>high.open);
  assert.notEqual(mouthPath(low.open,low.round),mouthPath(high.open,high.round));
});

test('phrase accents cue a nod, a delayed wrist gesture and a gentle return to rest',()=>{
  const motion=speechMotion(()=>.5);
  const still=pose=>Object.values(pose).every(value=>value===0);
  assert.ok(still(motion(0,0)));
  assert.ok(still(motion(3000,0)));
  motion(3010,.75);
  const lead=motion(3060,.7);
  assert.ok(lead.nod>0 && lead.arm<0 && lead.wrist===0);
  const follow=motion(3240,.7);
  assert.ok(follow.arm<-5 && follow.wrist<-5);
  // Steady volume alone should not trigger another nod or wave.
  const sustained=motion(3990,.7);
  assert.equal(Math.abs(sustained.nod)+Math.abs(sustained.arm),0);
  motion(4000,.98);
  const accent=motion(4140,.65);
  assert.ok(accent.nod>10 && accent.arm===0);
  assert.ok(still(motion(4750,0)));
});

test('phrases alternate a lifted hand with a lower, outward palm',()=>{
  const motion=speechMotion(()=>.5);
  motion(0,.7);
  const high=motion(340,.7);
  assert.ok(high.arm<-70);
  const rest=motion(1200,0);
  assert.ok(rest.arm===0 && rest.wrist===0);
  motion(1650,.75);
  const open=motion(1990,.75);
  assert.ok(open.arm<-30 && open.arm>-60);
  assert.ok(open.wrist<high.wrist);
});

test('a blink waits for a softer syllable, closes quickly and reopens more slowly',()=>{
  const motion=speechMotion(()=>0);
  motion(0,.8);
  assert.equal(motion(1650,.9).blink,0);
  motion(1720,.22);
  assert.equal(motion(1788,.22).blink,1);
  const opening=motion(1856,.1).blink;
  assert.ok(opening>0 && opening<1);
  assert.equal(motion(1920,0).blink,0);
  assert.equal(motion(6500,0).blink,0);
});

test('a reach follows the greeting, settles before nudging the flower and relaxes on a separate arc',()=>{
  const motion=speechMotion(()=>.5);
  motion(0,.65,true);
  assert.equal(motion(730,.7,true).reach,0);
  const lifting=motion(1160,.7,true);
  assert.ok(lifting.reach>0 && lifting.reach<1 && lifting.twist===0 && !lifting.returning);
  const contact=motion(1640,.7,true);
  assert.equal(contact.reach,1);
  assert.equal(contact.twist,0);
  const adjustment=motion(1980,.6,true);
  assert.equal(adjustment.reach,1);
  assert.equal(adjustment.twist,1);
  const release=motion(2520,.8,true);
  assert.ok(release.reach>0 && release.reach<1 && release.returning && release.twist<0);
  assert.equal(motion(3250,.8,true).reach,0);
  assert.equal(motion(8100,.6,true).reach,0);
  motion(21000,.6,true);
  assert.equal(motion(22900,.6,true).reach,1);
});

test('short clips skip the reach, pauses allow a gentle return, and new replies respect the cooldown',()=>{
  const next={current:0};
  const motion=speechMotion(()=>.5,next);
  motion(0,.7,true,2200);
  assert.equal(motion(1300,.6,true,900).reach,0);
  motion(2000,.7,true,5000);
  assert.equal(motion(3800,.6,true).reach,1);
  assert.equal(motion(3816,0,false).reach,1);
  assert.ok(motion(4650,0,false).reach<1);
  assert.equal(motion(5250,0,false).reach,0);
  const nextReply=speechMotion(()=>.5,next);
  nextReply(6100,.7,true);
  assert.equal(nextReply(7900,.7,true).reach,0);
});

test('the wrist stays joined to the sleeve with a limited bend for the whole lift and return',()=>{
  const target={x:279,y:493};
  for (const returning of [false,true]) {
    let previous;
    for (let i=0;i<=100;i++) {
      const pose=flowerPose(i/100,0,target,returning);
      const {x,y,elbowX,elbowY,forearm,angle,length}=pose;
      assert.ok(Math.abs(Math.hypot(x-elbowX,y-elbowY)-length)<.001);
      assert.ok(Math.abs(forearm-angle-64)<16);
      assert.ok(elbowX>=275 && elbowX<=340 && elbowY>=780 && elbowY<=855,'elbow stays in the cape opening');
      assert.ok(x>260 && x<460,'wrist stays in front of the outfit');
      assert.ok(angle<=1 && angle>=-186,'hand turns inward across the chest');
      if (previous) assert.ok(y<previous.y,'lift has no dip below the resting hand');
      if (previous) assert.ok(Math.hypot(x-previous.x,y-previous.y)<8);
      previous=pose;
    }
  }
  assert.deepEqual(flowerPose(1,1,target),flowerPose(1,1,target,true));
  assert.ok(flowerPose(.5,0,target,true).x>flowerPose(.5,0,target).x);
});

test('the fingertip stays attached to the petal as the flower and head turn',()=>{
  for (const twist of [-.15,0,.4,1]) {
    const target={x:250+twist*65,y:453-twist*54};
    const {x,y,angle}=flowerPose(1,twist,target);
    const rad=angle*Math.PI/180;
    assert.ok(Math.abs(x+21*Math.cos(rad)-91*Math.sin(rad)-target.x)<.001);
    assert.ok(Math.abs(y+21*Math.sin(rad)+91*Math.cos(rad)-target.y)<.001);
  }
});
