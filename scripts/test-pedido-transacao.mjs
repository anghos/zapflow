import assert from 'node:assert/strict';
import { startTestServer } from './lib/servidor-de-teste.mjs';

const { api, stop } = await startTestServer({ preload: new URL('./lib/falhas-pedido.mjs', import.meta.url) });
const post = (path, body) => api(path, { method: 'POST', body });
const patch = (id, body) => api(`/api/orders/${id}`, { method: 'PATCH', body });
const move = (id, toStage, fields = {}) => post('/api/kanban/move', { board: 'operational', entityId: id, toStage, ...fields });

try {
  const contactResponse = await post('/api/contacts', { name: 'Cliente transacional', phone: '5511987654321' });
  assert.equal(contactResponse.status, 200, contactResponse.text);
  const contact = contactResponse.json;
  const productResponse = await post('/api/catalog/v3/products', {
    name: 'Produto transacional', item_type: 'physical', price: 40, cost: 10, stock: 10,
  });
  assert.equal(productResponse.status, 201, productResponse.text);
  const product = productResponse.json.product;
  const create = (body) => post('/api/orders', { contact_id: contact.id, product_id: product.id, quantity: 2, ...body });

  async function snapshot() {
    const [bootstrap, finance, movements, history, audit, accounts] = await Promise.all([
      api('/api/bootstrap'),
      api('/api/finance/v3/entries'),
      api(`/api/catalog/v3/movements?productId=${product.id}`),
      api('/api/kanban/history'),
      api('/api/finance/v3/audit'),
      api('/api/finance/v3/accounts'),
    ]);
    for (const response of [bootstrap, finance, movements, history, audit, accounts]) assert.equal(response.status, 200);
    return {
      orders: bootstrap.json.orders.filter((order) => order.product_id === product.id),
      contact: bootstrap.json.contacts.find(({ id }) => id === contact.id),
      product: bootstrap.json.products.find(({ id }) => id === product.id),
      entries: finance.json.entries.filter((entry) => entry.contact_id === contact.id),
      movements: movements.json.movements,
      history: history.json.history,
      audit: audit.json.logs,
      accounts: accounts.json.accounts,
    };
  }

  async function assertRollback(operation, status, message) {
    const before = await snapshot();
    const response = await operation();
    assert.equal(response.status, status, response.text);
    assert.match(response.json.error, message);
    assert.deepEqual(await snapshot(), before);
  }

  await assertRollback(() => create({ quantity: 20 }), 409, /estoque/i);
  await assertRollback(() => create({ item_name: 'Falha financeira' }), 400, /Falha de teste no título/);
  await assertRollback(() => create({ item_name: 'Falha de histórico' }), 400, /Falha de teste no histórico/);

  const created = await create({ item_name: 'Pedido transacional' });
  assert.equal(created.status, 200, created.text);
  const orderId = created.json.order.id;
  let state = await snapshot();
  assert.equal(state.entries.length, 1);
  const entryId = state.entries[0].id;
  assert.equal(state.entries[0].status, 'pending');
  assert.equal(state.contact.stage, 'fechado');
  assert.equal(state.history.filter((event) => [orderId, contact.id].includes(event.entity_id)).length, 2);

  await assertRollback(() => patch(orderId, { op_stage: 'preparo', quantity: 20 }), 409, /estoque/i);
  await assertRollback(() => patch(orderId, { op_stage: 'preparo', quantity: 3, total_amount: 777 }), 400, /Falha de teste no valor/);
  await assertRollback(() => move(orderId, 'preparo', { note: 'Falha simulada no Kanban' }), 400, /Falha de teste no histórico/);
  await assertRollback(
    () => patch(orderId, { op_stage: 'preparo', quantity: 3, total_amount: 120, notes: 'Falha simulada na edição' }),
    400,
    /Falha de teste no histórico/
  );

  const changed = await patch(orderId, { op_stage: 'preparo', quantity: 3, total_amount: 120 });
  assert.equal(changed.status, 200, changed.text);
  state = await snapshot();
  assert.equal(state.orders[0].op_stage, 'preparo');
  assert.equal(state.product.stock, 7);
  assert.equal(state.entries[0].amount_cents, 12000);
  assert.equal(state.history.find((event) => event.from_stage === 'recebido' && event.entity_id === orderId).meta.totalAmount, 120);

  const stockMovement = (movement_type) => post('/api/catalog/v3/movements', { product_id: product.id, movement_type, quantity: 6 });
  assert.equal((await stockMovement('reserve')).status, 201);
  await assertRollback(() => patch(orderId, { quantity: 5 }), 409, /estoque/i);
  assert.equal((await stockMovement('release')).status, 201);

  await assertRollback(() => move(orderId, 'cancelado', { actor: 'Falha simulada' }), 400, /Falha de teste na auditoria/);
  assert.equal((await move(orderId, 'cancelado')).status, 200);
  state = await snapshot();
  assert.equal(state.product.stock, 10);
  assert.equal(state.entries[0].status, 'canceled');

  const reopened = await patch(orderId, { op_stage: 'preparo', quantity: 1, total_amount: 40 });
  assert.equal(reopened.status, 200, reopened.text);
  state = await snapshot();
  assert.equal(state.product.stock, 9);
  assert.equal(state.entries[0].status, 'pending');
  assert.equal(state.entries[0].amount_cents, 4000);

  const paymentPath = `/api/finance/v3/entries/${entryId}/payment`;
  const refundPath = `/api/finance/v3/entries/${entryId}/refund`;
  await assertRollback(() => post(paymentPath, { paid_at: '2026-12-04T12:00:00.000Z' }), 400, /Falha de teste na baixa/);
  assert.equal((await post(paymentPath, { amount: 10 })).status, 200);
  await assertRollback(() => patch(orderId, { total_amount: 50 }), 409, /pagamento registrado/);
  assert.equal((await post(paymentPath, {})).status, 200);
  state = await snapshot();
  assert.equal(state.entries[0].status, 'paid');
  assert.equal(state.orders[0].payment_status, 'paid');
  assert.equal(state.orders[0].paid_at, state.entries[0].paid_at);

  await assertRollback(() => post(refundPath, { amount: 13 }), 400, /Falha de teste na auditoria/);
  assert.equal((await post(refundPath, { amount: 10 })).status, 200);
  state = await snapshot();
  assert.equal(state.orders[0].refunded_amount, 10);
  assert.equal(state.entries[0].refunded_cents, 1000);

  console.log('✅ Pedido, estoque, financeiro e histórico revertem juntos após falhas.');
} finally {
  stop();
}
