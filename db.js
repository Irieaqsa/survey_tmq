'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Dual-engine database layer for The Reader's Compass:
 * - Default: built-in Node SQLite (node:sqlite) backed by DB_PATH
 * - Production Postgres: activated automatically when DATABASE_URL is set
 *
 * Privacy separation guarantee:
 * `responses` and `subscribers` are strictly separate tables with NO foreign
 * key, email, IP address, or join column linking them.
 */
async function createDatabase({ databaseUrl, dbPath }) {
  if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    return createPostgresDatabase(databaseUrl);
  }
  return createSqliteDatabase(dbPath);
}

function normalizeResponseRow(row) {
  let answers = {};
  if (row.answers_json && typeof row.answers_json === 'string') {
    try {
      answers = JSON.parse(row.answers_json);
    } catch {
      answers = {};
    }
  } else if (row.answers_json && typeof row.answers_json === 'object') {
    answers = row.answers_json;
  }
  const toIso = (val) => val instanceof Date ? val.toISOString() : String(val);
  return {
    responseId: row.response_id,
    group: row.exposure_group,
    includedInPrimaryAnalysis: Boolean(row.included_in_primary),
    submittedAt: toIso(row.submitted_at),
    durationSeconds: row.duration_seconds === null || row.duration_seconds === undefined
      ? null
      : Number(row.duration_seconds),
    answers
  };
}

function createSqliteDatabase(dbPath) {
  const { DatabaseSync } = require('node:sqlite');
  const resolved = path.resolve(dbPath || './data/survey.sqlite');
  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS responses (
      response_id TEXT PRIMARY KEY,
      exposure_group TEXT NOT NULL CHECK (exposure_group IN ('A', 'B', 'C')),
      included_in_primary INTEGER NOT NULL CHECK (included_in_primary IN (0, 1)),
      submitted_at TEXT NOT NULL,
      duration_seconds INTEGER,
      answers_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_responses_group ON responses (exposure_group);
    CREATE INDEX IF NOT EXISTS idx_responses_submitted_at ON responses (submitted_at DESC);

    -- Strictly isolated optional release-update opt-ins (no link to responses)
    CREATE TABLE IF NOT EXISTS subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      saved_at TEXT NOT NULL
    );
  `);

  const insertResponseStmt = db.prepare(`
    INSERT INTO responses (
      response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertResponseIgnoreStmt = db.prepare(`
    INSERT OR IGNORE INTO responses (
      response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertSubscriberStmt = db.prepare(`
    INSERT OR IGNORE INTO subscribers (email, saved_at) VALUES (?, ?)
  `);

  const listAllResponsesStmt = db.prepare(`
    SELECT response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
    FROM responses
    ORDER BY submitted_at DESC
  `);

  const listByGroupStmt = db.prepare(`
    SELECT response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
    FROM responses
    WHERE exposure_group = ?
    ORDER BY submitted_at DESC
  `);

  const listPrimaryStmt = db.prepare(`
    SELECT response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
    FROM responses
    WHERE exposure_group IN ('A', 'B')
    ORDER BY submitted_at DESC
  `);

  const deleteResponseStmt = db.prepare('DELETE FROM responses WHERE response_id = ?');
  const listSubscribersStmt = db.prepare('SELECT id, email, saved_at FROM subscribers ORDER BY saved_at DESC');
  const countSubscribersStmt = db.prepare('SELECT COUNT(*) AS cnt FROM subscribers');
  const countGroupsStmt = db.prepare(`
    SELECT exposure_group, COUNT(*) AS cnt
    FROM responses
    GROUP BY exposure_group
  `);

  return {
    engine: 'sqlite',
    location: resolved,

    async ping() {
      db.prepare('SELECT 1').get();
      return true;
    },

    async insertResponse(record) {
      insertResponseStmt.run(
        record.responseId,
        record.group,
        record.includedInPrimaryAnalysis ? 1 : 0,
        record.submittedAt,
        record.durationSeconds,
        JSON.stringify(record.answers || {})
      );
      return record;
    },

    async importResponses(records) {
      let added = 0;
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const r of records) {
          const info = insertResponseIgnoreStmt.run(
            r.responseId,
            r.group,
            r.includedInPrimaryAnalysis ? 1 : 0,
            r.submittedAt,
            r.durationSeconds,
            JSON.stringify(r.answers || {})
          );
          if (info.changes > 0) added += 1;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return added;
    },

    async insertSubscriber(email, savedAt) {
      const info = insertSubscriberStmt.run(email, savedAt);
      return { inserted: info.changes > 0 };
    },

    async listResponses(filter = 'ALL') {
      let rows;
      if (filter === 'AB') rows = listPrimaryStmt.all();
      else if (filter === 'A' || filter === 'B' || filter === 'C') rows = listByGroupStmt.all(filter);
      else rows = listAllResponsesStmt.all();
      return rows.map(normalizeResponseRow);
    },

    async listSubscribers() {
      return listSubscribersStmt.all().map(r => ({
        id: r.id,
        email: r.email,
        savedAt: r.saved_at
      }));
    },

    async getCounts() {
      const counts = { A: 0, B: 0, C: 0, total: 0, subscribers: 0 };
      for (const row of countGroupsStmt.all()) {
        counts[row.exposure_group] = Number(row.cnt);
        counts.total += Number(row.cnt);
      }
      counts.subscribers = Number(countSubscribersStmt.get().cnt);
      return counts;
    },

    async deleteResponse(responseId) {
      const info = deleteResponseStmt.run(responseId);
      return info.changes > 0;
    },

    async clearAll() {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec('DELETE FROM responses; DELETE FROM subscribers;');
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    async close() {
      db.close();
    }
  };
}

async function createPostgresDatabase(connectionString) {
  const { Pool } = require('pg');
  const isLocal = /localhost|127\.0\.0\.1/i.test(connectionString);
  const disableSsl = process.env.PGSSLMODE === 'disable' || isLocal;

  const pool = new Pool({
    connectionString,
    ssl: disableSsl ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS responses (
      response_id TEXT PRIMARY KEY,
      exposure_group TEXT NOT NULL CHECK (exposure_group IN ('A', 'B', 'C')),
      included_in_primary BOOLEAN NOT NULL,
      submitted_at TIMESTAMPTZ NOT NULL,
      duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
      answers_json JSONB NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_responses_group ON responses (exposure_group);
    CREATE INDEX IF NOT EXISTS idx_responses_submitted_at ON responses (submitted_at DESC);

    -- Strictly isolated optional release-update opt-ins (no link to responses)
    CREATE TABLE IF NOT EXISTS subscribers (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      saved_at TIMESTAMPTZ NOT NULL
    );

    -- Defense-in-depth for Supabase / PostgREST: enable RLS with no public policies
    -- and revoke direct API role access (only server connection reads/writes these).
    ALTER TABLE responses ENABLE ROW LEVEL SECURITY;
    ALTER TABLE subscribers ENABLE ROW LEVEL SECURITY;

    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE responses FROM anon;
        REVOKE ALL ON TABLE subscribers FROM anon;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE responses FROM authenticated;
        REVOKE ALL ON TABLE subscribers FROM authenticated;
      END IF;
    END
    $$;
  `);

  return {
    engine: 'postgres',
    location: 'DATABASE_URL',

    async ping() {
      await pool.query('SELECT 1');
      return true;
    },

    async insertResponse(record) {
      await pool.query(
        `INSERT INTO responses (
          response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
        ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          record.responseId,
          record.group,
          Boolean(record.includedInPrimaryAnalysis),
          record.submittedAt,
          record.durationSeconds,
          JSON.stringify(record.answers || {})
        ]
      );
      return record;
    },

    async importResponses(records) {
      let added = 0;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const r of records) {
          const res = await client.query(
            `INSERT INTO responses (
              response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
            ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)
            ON CONFLICT (response_id) DO NOTHING`,
            [
              r.responseId,
              r.group,
              Boolean(r.includedInPrimaryAnalysis),
              r.submittedAt,
              r.durationSeconds,
              JSON.stringify(r.answers || {})
            ]
          );
          if (res.rowCount > 0) added += 1;
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      return added;
    },

    async insertSubscriber(email, savedAt) {
      const res = await pool.query(
        'INSERT INTO subscribers (email, saved_at) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING',
        [email, savedAt]
      );
      return { inserted: res.rowCount > 0 };
    },

    async listResponses(filter = 'ALL') {
      let res;
      if (filter === 'AB') {
        res = await pool.query(
          `SELECT response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
           FROM responses WHERE exposure_group IN ('A', 'B') ORDER BY submitted_at DESC`
        );
      } else if (filter === 'A' || filter === 'B' || filter === 'C') {
        res = await pool.query(
          `SELECT response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
           FROM responses WHERE exposure_group = $1 ORDER BY submitted_at DESC`,
          [filter]
        );
      } else {
        res = await pool.query(
          `SELECT response_id, exposure_group, included_in_primary, submitted_at, duration_seconds, answers_json
           FROM responses ORDER BY submitted_at DESC`
        );
      }
      return res.rows.map(normalizeResponseRow);
    },

    async listSubscribers() {
      const res = await pool.query('SELECT id, email, saved_at FROM subscribers ORDER BY saved_at DESC');
      return res.rows.map(r => ({
        id: r.id,
        email: r.email,
        savedAt: r.saved_at instanceof Date ? r.saved_at.toISOString() : String(r.saved_at)
      }));
    },

    async getCounts() {
      const counts = { A: 0, B: 0, C: 0, total: 0, subscribers: 0 };
      const groupRes = await pool.query('SELECT exposure_group, COUNT(*)::int AS cnt FROM responses GROUP BY exposure_group');
      for (const row of groupRes.rows) {
        counts[row.exposure_group] = Number(row.cnt);
        counts.total += Number(row.cnt);
      }
      const subRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM subscribers');
      counts.subscribers = Number(subRes.rows[0].cnt);
      return counts;
    },

    async deleteResponse(responseId) {
      const res = await pool.query('DELETE FROM responses WHERE response_id = $1', [responseId]);
      return res.rowCount > 0;
    },

    async clearAll() {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM responses');
        await client.query('DELETE FROM subscribers');
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async close() {
      await pool.end();
    }
  };
}

module.exports = { createDatabase };
