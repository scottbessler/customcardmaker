//! The SQLite handle every store shares.
//!
//! One file, `customcardmaker.db`, under `DATA_PATH`. Writes stay on local disk;
//! durability past the machine is Litestream's job, shipping the WAL to object
//! storage behind the process (see STORAGE.md). Every statement runs on the
//! blocking pool behind one connection, so the database has a single writer.
//! Readers queue behind it, which costs nothing at this size; a read pool is
//! the answer when that stops being true, not before.

use anyhow::{Context, Result};
use rusqlite::Connection;
use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

/// Statements the database is opened with. `NORMAL` is the durability WAL is
/// built for: a process crash loses nothing, and a machine crash loses only
/// the last checkpoint — strictly better than the write-then-rename the JSON
/// stores use today, which fsyncs neither the file nor the directory.
const PRAGMAS: &str = "
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
";

/// Ordered, append-only. A migration that has shipped is never edited; the
/// next change is the next entry.
const MIGRATIONS: &[&str] = &[
    // 1: a set is a named collection of cards, with the short code printed on
    // each one (`LEA`, `MH3`).
    "CREATE TABLE sets (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        code       TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    ) WITHOUT ROWID;",
    // 2: a card is one JSON document plus the columns something queries on.
    // `position` is the collector order within the set.
    "CREATE TABLE cards (
        id         TEXT PRIMARY KEY,
        set_id     TEXT NOT NULL REFERENCES sets(id) ON DELETE CASCADE,
        position   INTEGER NOT NULL,
        doc        TEXT NOT NULL,
        updated_at TEXT NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX cards_by_set ON cards (set_id, position);",
    // 3: accounts. A passkey credential list is read whole, so it is one JSON
    // document; `username_key` is the lower-cased name the UNIQUE index guards.
    "CREATE TABLE users (
        id           TEXT PRIMARY KEY,
        username     TEXT NOT NULL,
        username_key TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        credentials  TEXT NOT NULL,
        created_at   TEXT NOT NULL
    ) WITHOUT ROWID;",
    // 4: a set belongs to one account. Nullable because SQLite cannot add a
    // NOT NULL column without a default; a set with no owner is unreachable,
    // which is the right outcome for one made before accounts existed.
    "ALTER TABLE sets ADD COLUMN owner_id TEXT REFERENCES users(id) ON DELETE CASCADE;
    CREATE INDEX sets_by_owner ON sets (owner_id, updated_at);",
    // 5: uploaded card art. The image bytes live in a file beside the database
    // (`art/<id>`), not in it: a few megabytes read through the single
    // connection would stall every other request. The row says whose it is.
    "CREATE TABLE art (
        id           TEXT PRIMARY KEY,
        owner_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content_type TEXT NOT NULL,
        bytes        INTEGER NOT NULL,
        created_at   TEXT NOT NULL
    ) WITHOUT ROWID;",
    // 6: a set can be published to the gallery. Private is the default, and a
    // set made before this existed stays private.
    "ALTER TABLE sets ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;
    CREATE INDEX sets_public ON sets (is_public, updated_at);",
    // 7: the look a set's cards wear unless a card says otherwise. Text, not a
    // foreign key: the list of templates lives in code and grows without a migration.
    "ALTER TABLE sets ADD COLUMN default_template TEXT NOT NULL DEFAULT 'modern';",
    // 8: who made an image and under what licence, kept with the image. Null for
    // an upload, which is the owner's own.
    "ALTER TABLE art ADD COLUMN credit TEXT;",
    // 9: a set may choose the mark printed on its cards.
    "ALTER TABLE sets ADD COLUMN symbol TEXT NOT NULL DEFAULT 'circle';",
    // 10: a static SVG silhouette overrides the preset mark.
    "ALTER TABLE sets ADD COLUMN symbol_svg TEXT NOT NULL DEFAULT '';",
];

#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
    path: PathBuf,
}

impl Db {
    /// Open (creating if absent) the database under a `DATA_PATH` root.
    pub async fn open(root: impl AsRef<Path>) -> Result<Self> {
        let root = root.as_ref().to_path_buf();
        tokio::fs::create_dir_all(&root)
            .await
            .with_context(|| format!("failed to create data directory {}", root.display()))?;
        let path = root.join("customcardmaker.db");
        let opened = path.clone();
        let conn = tokio::task::spawn_blocking(move || -> Result<Connection> {
            let conn = Connection::open(&opened)
                .with_context(|| format!("failed to open {}", opened.display()))?;
            conn.execute_batch(PRAGMAS)
                .context("failed to configure the database")?;
            migrate(&conn)?;
            Ok(conn)
        })
        .await??;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            path,
        })
    }

    /// Where the database lives, for the operator-facing bits (backup,
    /// replication, the conservation checker).
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Run one closure against the connection on the blocking pool.
    pub async fn call<T, F>(&self, f: F) -> Result<T>
    where
        F: FnOnce(&mut Connection) -> Result<T> + Send + 'static,
        T: Send + 'static,
    {
        let conn = self.conn.clone();
        tokio::task::spawn_blocking(move || {
            // A poisoned lock means a previous caller panicked mid-statement.
            // The connection itself is still sound — SQLite rolls back an
            // unfinished transaction — so carry on rather than cascade.
            let mut guard = conn.lock().unwrap_or_else(|e| e.into_inner());
            f(&mut guard)
        })
        .await?
    }
}

/// Apply every migration the database has not seen, in one transaction each.
/// `user_version` is the count applied so far.
fn migrate(conn: &Connection) -> Result<()> {
    let applied = conn.query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))? as usize;
    if applied > MIGRATIONS.len() {
        anyhow::bail!(
            "database is at schema version {applied}, newer than this build's {}",
            MIGRATIONS.len()
        );
    }
    for (index, statement) in MIGRATIONS.iter().enumerate().skip(applied) {
        let version = index + 1;
        conn.execute_batch(&format!(
            "BEGIN; {statement} PRAGMA user_version = {version}; COMMIT;"
        ))
        .with_context(|| format!("migration {version} failed"))?;
    }
    Ok(())
}

#[cfg(test)]
pub mod tests {
    use super::*;

    async fn scratch() -> (tempdir::Dir, Db) {
        let dir = tempdir::Dir::new();
        let db = Db::open(dir.path()).await.unwrap();
        (dir, db)
    }

    #[tokio::test]
    async fn migrations_apply_once_and_are_idempotent() {
        let (dir, db) = scratch().await;
        let version = db
            .call(|c| Ok(c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))?))
            .await
            .unwrap();
        assert_eq!(version as usize, MIGRATIONS.len());
        drop(db);

        // Reopening the same file applies nothing and loses nothing.
        let db = Db::open(dir.path()).await.unwrap();
        let version = db
            .call(|c| Ok(c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))?))
            .await
            .unwrap();
        assert_eq!(version as usize, MIGRATIONS.len());
    }

    #[tokio::test]
    async fn opens_in_wal_mode() {
        let (_dir, db) = scratch().await;
        let mode: String = db
            .call(|c| Ok(c.query_row("PRAGMA journal_mode", [], |r| r.get(0))?))
            .await
            .unwrap();
        assert_eq!(mode, "wal");
    }

    /// A directory that cleans up after itself, so tests stop leaving trees
    /// behind in the system temp dir the way the JSON store tests do.
    pub mod tempdir {
        use std::path::{Path, PathBuf};
        pub struct Dir(PathBuf);
        impl Default for Dir {
            fn default() -> Self {
                Self::new()
            }
        }
        impl Dir {
            pub fn new() -> Self {
                let path = std::env::temp_dir()
                    .join(format!("customcardmaker-db-{}", uuid::Uuid::new_v4()));
                std::fs::create_dir_all(&path).unwrap();
                Self(path)
            }
            pub fn path(&self) -> &Path {
                &self.0
            }
        }
        impl Drop for Dir {
            fn drop(&mut self) {
                let _ = std::fs::remove_dir_all(&self.0);
            }
        }
    }
}
