import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  brand_name TEXT NOT NULL,
  brand_aliases TEXT NOT NULL DEFAULT '[]',
  own_domains TEXT NOT NULL DEFAULT '[]',
  category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  facts TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'JP',
  ga4_property_id TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS competitors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '[]',
  domains TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prompts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  intent TEXT NOT NULL DEFAULT 'other',
  keyword TEXT NOT NULL DEFAULT '',
  volume INTEGER,
  volume_source TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  engines TEXT NOT NULL DEFAULT '[]',
  samples INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'queued',
  total INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  error TEXT
);
CREATE TABLE IF NOT EXISTS responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  prompt_id INTEGER NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  engine TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  sample_idx INTEGER NOT NULL DEFAULT 0,
  answer TEXT NOT NULL DEFAULT '',
  search_queries TEXT NOT NULL DEFAULT '[]',
  latency_ms INTEGER,
  error TEXT,
  raw TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_resp_run ON responses(run_id);
CREATE INDEX IF NOT EXISTS idx_resp_prompt ON responses(prompt_id);
CREATE TABLE IF NOT EXISTS mentions (
  response_id INTEGER NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,          -- own | competitor
  entity_id INTEGER NOT NULL,         -- project id (own) or competitor id
  first_pos INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  sentiment REAL
);
CREATE INDEX IF NOT EXISTS idx_mentions_resp ON mentions(response_id);
CREATE TABLE IF NOT EXISTS citations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  response_id INTEGER NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  domain TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  cited INTEGER NOT NULL DEFAULT 1,   -- 1=回答で引用 0=検索で取得のみ
  position INTEGER NOT NULL DEFAULT 0,
  source_type TEXT NOT NULL,          -- own | competitor | review | ugc | media | wikipedia | gov | other
  entity_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_cit_resp ON citations(response_id);
CREATE TABLE IF NOT EXISTS response_checks (
  response_id INTEGER PRIMARY KEY REFERENCES responses(id) ON DELETE CASCADE,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS domain_labels (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  source_type TEXT NOT NULL,
  PRIMARY KEY (project_id, domain)
);
CREATE TABLE IF NOT EXISTS traffic_daily (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  source TEXT NOT NULL,
  medium TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL,              -- ai | organic | other
  ai_engine TEXT,
  landing_page TEXT NOT NULL DEFAULT '',
  sessions INTEGER NOT NULL DEFAULT 0,
  conversions REAL NOT NULL DEFAULT 0,
  origin TEXT NOT NULL                -- ga4 | csv | log | demo
);
CREATE INDEX IF NOT EXISTS idx_traffic ON traffic_daily(project_id, date);
CREATE TABLE IF NOT EXISTS google_connections (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  service TEXT NOT NULL,              -- gsc | ga4
  refresh_token TEXT NOT NULL,        -- AES-256-GCM で暗号化済み
  property TEXT NOT NULL DEFAULT '',
  properties TEXT NOT NULL DEFAULT '[]',
  last_error TEXT NOT NULL DEFAULT '',
  last_synced_at TEXT,
  connected_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (project_id, service)
);
CREATE TABLE IF NOT EXISTS gsc_metrics (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,                -- overall | ai（overall の内数）
  dimension TEXT NOT NULL,            -- date | page | query
  key TEXT NOT NULL,
  clicks INTEGER NOT NULL,
  impressions INTEGER NOT NULL,
  position REAL,
  PRIMARY KEY (project_id, scope, dimension, key)
);
CREATE TABLE IF NOT EXISTS bot_hits (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  bot TEXT NOT NULL,
  operator TEXT NOT NULL,
  purpose TEXT NOT NULL,              -- training | search | user | other
  path TEXT NOT NULL,
  status INTEGER NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0,
  origin TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bot ON bot_hits(project_id, date);
CREATE TABLE IF NOT EXISTS audits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  score INTEGER NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL DEFAULT 'todo', -- todo | doing | done | dismissed
  origin TEXT NOT NULL DEFAULT 'auto', -- auto | manual | ai
  rule_key TEXT,
  evidence TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  done_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_actions_rule ON actions(project_id, rule_key);
CREATE TABLE IF NOT EXISTS drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                 -- faq | article | rewrite
  title TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft', -- draft | approved | pushed
  external_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS diagnoses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  prompt_id INTEGER NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  run_id INTEGER,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

let _db: Database.Database | null = null;

export function db(): Database.Database {
  if (_db) return _db;
  const file = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "aio.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const d = new Database(file);
  d.pragma("journal_mode = WAL");
  d.pragma("foreign_keys = ON");
  d.pragma("busy_timeout = 5000");
  d.exec(SCHEMA);
  _db = d;
  return d;
}

export function j<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export function tx<T>(fn: () => T): T {
  return db().transaction(fn)();
}
