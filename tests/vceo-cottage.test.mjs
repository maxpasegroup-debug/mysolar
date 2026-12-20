import test from 'node:test';
import assert from 'node:assert/strict';
import {gardenBend,gardenWind} from '../client/components/ui/vceo-cottage.js';

test('the breeze reaches the outer branches and leaves the cottage and ground anchored',()=>{
  const advance=gardenWind();
  const fixed=[[366,274],[444,257],[423,358],[515,449],[237,430],[369,502],[365,635],[665,661]];
  let min=0,max=0,lag=0;
  for(let i=0;i<420;i++){
    const wind=advance(1/30);
    for(const [x,y] of fixed) assert.equal(Math.hypot(...gardenBend(x,y,wind)),0);
    const [tip]=gardenBend(401,77,wind);
    min=Math.min(min,tip);
    max=Math.max(max,tip);
    lag=Math.max(lag,Math.abs(wind[1]-wind[2]));
    assert.ok(Math.abs(tip)<22,'the crown stays within its padding');
  }
  assert.ok(min < -8 && max > 8);
  assert.ok(lag>.4,'the two sides respond at different times');
});

test('wind follows elapsed time and resumes smoothly after a suspended frame',()=>{
  const slow=gardenWind(),fast=gardenWind();
  for(let i=0;i<90;i++){
    fast(1/60);
    assert.deepEqual(slow(1/30),fast(1/60));
  }
  assert.deepEqual(slow(120),fast(.08));
});
