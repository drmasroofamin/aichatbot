import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';

export function createStore(path = '.data/vaadi.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  if (path !== ':memory:') chmodSync(path, 0o600);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, business_id TEXT NOT NULL, state TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, session_id TEXT UNIQUE NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS channel_sessions (sender TEXT PRIMARY KEY, session_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS whatsapp_events (id TEXT PRIMARY KEY, response TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0, notified INTEGER NOT NULL DEFAULT 0);`);
  const eventColumns = db.prepare('PRAGMA table_info(whatsapp_events)').all();
  if (!eventColumns.some(column => column.name === 'notified')) db.exec('ALTER TABLE whatsapp_events ADD COLUMN notified INTEGER NOT NULL DEFAULT 0');
  db.prepare("DELETE FROM sessions WHERE julianday(updated_at) < julianday('now', '-7 days')").run();
  return {
    db,
    deleteSession(id) { db.prepare('DELETE FROM sessions WHERE id = ?').run(id); },
    getSession(id) { const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(id); return row ? JSON.parse(row.state) : null; },
    saveSession(s) { db.prepare('INSERT OR REPLACE INTO sessions VALUES (?, ?, ?, ?)').run(s.id, s.businessId, JSON.stringify(s), new Date().toISOString()); },
    addBooking(b, sessionId) { db.prepare('INSERT INTO bookings VALUES (?, ?, ?)').run(b.id, sessionId, JSON.stringify(b)); },
    listBookings() { return db.prepare('SELECT data FROM bookings ORDER BY rowid DESC LIMIT 100').all().map(r => JSON.parse(r.data)); },
    getChannel(sender) { return db.prepare('SELECT session_id FROM channel_sessions WHERE sender = ?').get(sender)?.session_id; },
    setChannel(sender, id) { db.prepare('INSERT OR REPLACE INTO channel_sessions VALUES (?, ?)').run(sender, id); },
    updateEvent(id, response) { db.prepare('UPDATE whatsapp_events SET response = ? WHERE id = ?').run(JSON.stringify(response), id); },
    getEvent(id) { const row = db.prepare('SELECT * FROM whatsapp_events WHERE id = ?').get(id); return row ? { response: JSON.parse(row.response), sent: Boolean(row.sent), notified: Boolean(row.notified) } : null; },
    saveEvent(id, response) { db.prepare('INSERT INTO whatsapp_events (id, response, sent, notified) VALUES (?, ?, 0, 0)').run(id, JSON.stringify(response)); },
    markSent(id) { db.prepare('UPDATE whatsapp_events SET sent = 1 WHERE id = ?').run(id); },
    markNotified(id) { db.prepare('UPDATE whatsapp_events SET notified = 1 WHERE id = ?').run(id); },
    transaction(fn) { db.exec('BEGIN IMMEDIATE'); try { const result = fn(); db.exec('COMMIT'); return result; } catch(e) { db.exec('ROLLBACK'); throw e; } },
    close() { db.close(); },
  };
}
