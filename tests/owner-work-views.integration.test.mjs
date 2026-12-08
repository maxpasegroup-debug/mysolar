import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { connectedFixture } from './helpers/connected-fixture.mjs';

test('owner work queues return the records behind dashboard counts within the company', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const { a, b } = await connectedFixture(t);
  const root = '/companies/current/operations';
  async function request(client, path, body) {
    const response = await client.request(root + path, body ? 'POST' : 'GET', body);
    assert.equal(response.status, body ? 201 : 200, JSON.stringify(response.data));
    return response.data;
  }
  async function task(client, dueDate) {
    return request(client, '/tasks', {
      operationKey: randomUUID(), title: 'Site survey', description: '', contactId: null, orderId: null,
      projectId: null, serviceId: null, assigneeId: client.user.id, priority: 'normal', dueDate
    });
  }
  const overdue = await task(a, '2020-01-01');
  await task(a, '2099-01-01');
  await task(b, '2020-01-01');
  const tasks = await request(a, '/list/tasks?view=overdue');
  assert.deepEqual(tasks.items.map(row => row.id), [overdue.id]);
  const attention = await request(a, '/list/tasks?view=attention');
  assert.deepEqual(attention.items.map(row => row.id), [overdue.id]);

  async function stock(sku, quantity) {
    const row = await request(a, '/inventory', {
      operationKey: randomUUID(), name: sku, sku, productId: '', unit: 'unit', warehouse: 'Test store', threshold: '2'
    });
    if (quantity) {
      const movement = await a.request(root + '/inventory/' + row.id + '/adjust', 'POST', {
        operationKey: randomUUID(), kind: 'opening', direction: 'add', quantity, unitCost: '1',
        reason: 'Opening stock count', costReference: 'Opening balance'
      });
      assert.equal(movement.status, 200, JSON.stringify(movement.data));
    }
    return row;
  }
  const low = await stock('At threshold', '2');
  await stock('Above threshold', '3');
  await stock('No balance recorded', null);
  const stockQueue = await request(a, '/list/inventory?view=low');
  assert.deepEqual(stockQueue.items.map(row => row.id), [low.id]);

  const dashboard = await request(a, '/dashboard');
  assert.equal(dashboard.boss.team.overdueTasks, tasks.total);
  assert.equal(dashboard.cards.find(card => card.kind === 'inventory').value, stockQueue.total);
  for (const [kind, view] of [['invoices','outstanding'], ['invoices','overdue'], ['projects','attention'], ['funding','attention'], ['service','attention'], ['leads','attention']]) {
    await request(a, '/list/' + kind + '?view=' + view);
  }
});
