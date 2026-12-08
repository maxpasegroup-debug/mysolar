import assert from 'node:assert/strict';
import test from 'node:test';
import {deliveryPinAt} from '../server/marketplace/delivery-pin-lookup.js';
import {polygonContains} from '../server/marketplace/point-in-polygon.js';

test('coordinates in different postal areas of the same city resolve to their own PIN', async () => {
  // The Delhi district directory lists Connaught Place and Hauz Khas Market separately.
  assert.equal(await deliveryPinAt(28.6328, 77.2197), '110001');
  assert.equal(await deliveryPinAt(28.54945, 77.2000), '110016');
  assert.equal(await deliveryPinAt(9.9651, 76.2424), '682001'); // Fort Kochi
});

test('delivery PIN lookup returns no match outside coverage or for invalid coordinates', async () => {
  assert.equal(await deliveryPinAt(27.7172, 85.324), null); // Kathmandu
  assert.equal(await deliveryPinAt(15.49, 73.4), null); // Offshore from Goa
  assert.equal(await deliveryPinAt(NaN, 77.2197), null);
  assert.equal(await deliveryPinAt(28.6328, '77.2197'), null);
});

test('a postal polygon excludes its interior holes', () => {
  const area = [
    [[0, 0], [6, 0], [6, 6], [0, 6], [0, 0]],
    [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]]
  ];
  assert.equal(polygonContains(1, 1, area), true);
  assert.equal(polygonContains(3, 3, area), false);
  assert.equal(polygonContains(7, 5, area), false);
});
