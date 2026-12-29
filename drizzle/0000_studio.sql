CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('admin','customer')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE UNIQUE INDEX only_one_admin ON users(role) WHERE role='admin';
--> statement-breakpoint
CREATE TABLE orders (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, size TEXT NOT NULL, faces INTEGER NOT NULL CHECK(faces BETWEEN 1 AND 20), instructions TEXT NOT NULL, total INTEGER, status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','reviewing','confirmed','completed','cancelled')), photo_key TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE INDEX order_owner_time ON orders(owner_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL REFERENCES orders(id), actor TEXT NOT NULL, action TEXT NOT NULL, at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE progress (owner_id TEXT NOT NULL REFERENCES users(id), concept INTEGER NOT NULL CHECK(concept BETWEEN 1 AND 200), recalled INTEGER NOT NULL CHECK(recalled IN (0,1)), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(owner_id,concept));
