import { DatabaseSync } from 'node:sqlite';
import { EventLedger } from './event-ledger.mjs';

// The fixture supplies trusted links. Production identity resolution is separate.
export class SqliteLedger {
  constructor(path, links, questions) {
    this.links = new Map(links);
    this.validator = new EventLedger(links, questions);
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS events (
        event_id TEXT PRIMARY KEY, learner TEXT NOT NULL, payload TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS events_learner ON events(learner);`);
    this.insert = this.db.prepare('INSERT INTO events(event_id, learner, payload) VALUES (?, ?, ?) ON CONFLICT(event_id) DO NOTHING');
    this.lookup = this.db.prepare('SELECT payload FROM events WHERE event_id = ?');
    this.list = this.db.prepare('SELECT payload FROM events WHERE learner = ? ORDER BY rowid');
  }
  accept(principal, event) {
    const validation = new EventLedger(this.links, [...this.validator.questions.values()]);
    validation.accept(principal, event);
    const learner = this.links.get(`${principal.channel}:${principal.subject}`);
    const record = validation.attempts(learner)[0];
    const payload = JSON.stringify(record);
    const result = this.insert.run(record.eventId, learner, payload);
    if (result.changes === 1) return {duplicate:false};
    if (this.lookup.get(record.eventId).payload !== payload) throw new Error('event_conflict');
    return {duplicate:true};
  }
  attempts(learner) { return this.list.all(learner).map(row => JSON.parse(row.payload)); }
  close() { this.db.close(); }
}
