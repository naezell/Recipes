CREATE TABLE IF NOT EXISTS gift_access (
  id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL,
  claimed INTEGER, revoked INTEGER, claim_session TEXT
);
CREATE TABLE IF NOT EXISTS cookbook_passkeys (
  id TEXT PRIMARY KEY, public_key BLOB NOT NULL, counter INTEGER NOT NULL,
  label TEXT NOT NULL, created INTEGER NOT NULL, key_scope TEXT NOT NULL, gift TEXT, last_session TEXT
);
CREATE TABLE IF NOT EXISTS access_sessions (
  session TEXT PRIMARY KEY REFERENCES owner_sessions(token_hash) ON DELETE CASCADE,
  gift TEXT, credential TEXT
);
CREATE TABLE IF NOT EXISTS passkey_challenges (
  ticket TEXT PRIMARY KEY, challenge TEXT NOT NULL, purpose TEXT NOT NULL,
  expires INTEGER NOT NULL, session TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS challenge_expiry ON passkey_challenges(expires);
