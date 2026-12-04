-- Antismart — PostgreSQL / Supabase Schema (v2)
-- Направление: AI Software — Ақылды қала (Кызылординская область)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS admin_users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(64) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(128) NOT NULL,
    role VARCHAR(32) DEFAULT 'admin',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issues (
    id SERIAL PRIMARY KEY,
    ticket_code VARCHAR(32) UNIQUE NOT NULL,
    description TEXT NOT NULL,
    ai_summary VARCHAR(500) NOT NULL,
    category VARCHAR(32) NOT NULL CHECK (category IN ('roads', 'water', 'electricity', 'waste', 'safety', 'landscaping')),
    priority VARCHAR(16) NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    status VARCHAR(20) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved')),
    department VARCHAR(200) NOT NULL,
    ai_confidence REAL NOT NULL DEFAULT 0.92,
    ai_provider VARCHAR(48) NOT NULL DEFAULT 'local-hybrid-nlp',
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    duplicate_of_id INTEGER REFERENCES issues(id) ON DELETE SET NULL,
    duplicate_score REAL DEFAULT 0.0,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    address VARCHAR(255) NOT NULL,
    district VARCHAR(120) DEFAULT 'Центр',
    photo_url VARCHAR(500),
    reporter_name VARCHAR(120),
    reporter_contact VARCHAR(120),
    admin_comment TEXT,
    upvotes INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_issues_category ON issues(category);
CREATE INDEX IF NOT EXISTS idx_issues_status ON issues(status);
CREATE INDEX IF NOT EXISTS idx_issues_priority ON issues(priority);
CREATE INDEX IF NOT EXISTS idx_issues_created_at ON issues(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_issues_coords ON issues(latitude, longitude);
