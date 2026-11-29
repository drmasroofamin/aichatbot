import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createStore } from '../server/store.js';

test('SQLite enquiries survive reopening and failed transactions roll back', t => {
  const dir=mkdtempSync(join(tmpdir(),'vaadi-store-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'data.sqlite');
  let store=createStore(file);
  store.addBooking({id:'persistence-test',customerName:'Test guest'},'session-1');
  assert.throws(()=>store.transaction(()=>{
    store.addBooking({id:'rollback-test'},'session-2');
    throw new Error('rollback');
  }),/rollback/);
  store.close(); store=createStore(file);
  try { assert.deepEqual(store.listBookings(),[{id:'persistence-test',customerName:'Test guest'}]); }
  finally {store.close();}
});

test('an older whatsapp event table gains a notified column', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vaadi-migrate-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'data.sqlite');
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE whatsapp_events (id TEXT PRIMARY KEY, response TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0)');
  db.close();
  const store = createStore(file);
  try {
    const columns = store.db.prepare('PRAGMA table_info(whatsapp_events)').all().map(column => column.name);
    assert.ok(columns.includes('notified'));
    store.saveEvent('legacy-shape', { messages: [{ text: 'ok' }] });
    assert.equal(store.getEvent('legacy-shape').notified, false);
  } finally { store.close(); }
});

test('startup expires sessions after seven days but preserves fresh sessions and enquiries', t => {
  const dir=mkdtempSync(join(tmpdir(),'vaadi-retention-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'data.sqlite');
  let store=createStore(file);
  store.saveSession({id:'expired',businessId:'lovelyresorts',details:{customerName:'Old guest'}});
  store.saveSession({id:'fresh',businessId:'lovelyresorts',details:{}});
  store.addBooking({id:'retained'},'expired');
  store.db.prepare('UPDATE sessions SET updated_at=? WHERE id=?').run(new Date(Date.now()-8*86400000).toISOString(),'expired');
  store.close(); store=createStore(file);
  try {
    assert.equal(store.getSession('expired'),null);
    assert.equal(store.getSession('fresh').id,'fresh');
    assert.equal(store.listBookings()[0].id,'retained');
  } finally {store.close();}
});
