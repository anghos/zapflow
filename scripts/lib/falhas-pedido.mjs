import assert from 'node:assert/strict';

assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.ZAPFLOW_TEST_MEMORY, '1');
const { DB_PATH, db } = await import('../../server/db.mjs');
assert.equal(DB_PATH, ':memory:');
await import('../../server/kanban.mjs');

db.exec(`
  CREATE TEMP TRIGGER falha_titulo_pedido
  BEFORE INSERT ON fin_entries WHEN NEW.title LIKE 'Pedido: Falha financeira (%'
  BEGIN SELECT RAISE(ABORT, 'Falha de teste no título'); END;

  CREATE TEMP TRIGGER falha_valor_pedido
  BEFORE UPDATE OF amount_cents ON fin_entries WHEN NEW.amount_cents = 77700
  BEGIN SELECT RAISE(ABORT, 'Falha de teste no valor do título'); END;

  CREATE TEMP TRIGGER falha_historico_pedido
  BEFORE INSERT ON kanban_history
  WHEN NEW.board = 'operational' AND (
    NEW.entity_name LIKE '% · Falha de histórico' OR
    (NEW.entity_name LIKE '% · Pedido transacional' AND NEW.note = 'Falha simulada no Kanban') OR
    json_extract(NEW.meta_json, '$.after.notes') = 'Falha simulada na edição'
  )
  BEGIN SELECT RAISE(ABORT, 'Falha de teste no histórico'); END;

  CREATE TEMP TRIGGER falha_auditoria_pedido
  BEFORE INSERT ON fin_audit_log
  WHEN (NEW.action = 'cancel_by_order' AND NEW.actor = 'Falha simulada') OR
    (NEW.action = 'refund' AND json_extract(NEW.after_json, '$.refunded_cents') = 1300)
  BEGIN SELECT RAISE(ABORT, 'Falha de teste na auditoria'); END;

  CREATE TEMP TRIGGER falha_pagamento_pedido
  BEFORE UPDATE OF payment_status ON orders WHEN NEW.paid_at = '2026-12-04T12:00:00.000Z'
  BEGIN SELECT RAISE(ABORT, 'Falha de teste na baixa do pedido'); END;
`);
