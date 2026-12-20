import test from 'node:test';
import assert from 'node:assert/strict';
import {hangingRope} from '../client/components/ui/vceo-rope.js';

const bends=path=>[...path.matchAll(/Q(\S+)/g)].map(match=>Number(match[1]));

test('the rope follows the palm while the fixed end stays pinned',()=>{
  const rope=hangingRope(80,80);
  const path=rope.advance(.016,110,415);
  assert.ok(path.startsWith('M80 0'));
  assert.ok(path.endsWith('L110 415'));
  assert.ok(bends(path).some(x=>x>80 && x<110));
  const resumed=rope.advance(8,96,350);
  assert.ok(resumed.endsWith('L96 350'));
  assert.ok(bends(resumed).every(x=>Number.isFinite(x) && Math.abs(x-80)<50));
});

test('only nearby pointer motion excites the string and its waves die away',()=>{
  const rope=hangingRope(120,120);
  const step=()=>rope.advance(1/60,120,500);
  const rest=step();
  rope.pluck(300,250,20,500);
  assert.equal(step(),rest);
  rope.pluck(120,250,20,500);
  assert.ok(bends(step()).some(x=>x>122));
  for (let i=0;i<180;i++) step();
  assert.ok(bends(step()).every(x=>Math.abs(x-120)<.01));
});
