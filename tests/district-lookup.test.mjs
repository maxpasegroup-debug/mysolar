import assert from 'node:assert/strict';
import test from 'node:test';
import {districtAt} from '../server/marketplace/district-lookup.js';

test('directory coordinates resolve to distinct canonical service districts',()=>{
  assert.deepEqual(districtAt(9.9312,76.2673),{state:'Kerala',district:'Ernakulam'});
  assert.deepEqual(districtAt(12.9716,77.5946),{state:'Karnataka',district:'Bengaluru Urban'});
  assert.deepEqual(districtAt(13.2478,77.7133),{state:'Karnataka',district:'Bengaluru Rural'});
});

test('outside points within the India bounding box do not match coverage',()=>{
  assert.equal(districtAt(27.7172,85.324),null); // Kathmandu
  assert.equal(districtAt(9.9312,75.9),null); // offshore from Kochi
  assert.equal(districtAt(NaN,76.2673),null);
});
