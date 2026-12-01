import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listMessages, sendMessage, status } from '../whatsapp.js';

test('WhatsApp starts disconnected and does not expose a QR before pairing', () => {
  const current = status();
  assert.equal(current.state, 'disconnected');
  assert.equal(current.connected, false);
  assert.equal(current.qr, null);
  assert.equal(current.experimental, true);
  assert.deepEqual(listMessages(), []);
});

test('manual send is refused while WhatsApp is disconnected', async () => {
  await assert.rejects(sendMessage('5585999999999', 'Teste'), /WhatsApp não está conectado/);
});
