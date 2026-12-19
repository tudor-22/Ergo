CREATE TABLE projects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name text NOT NULL, instructions text NOT NULL DEFAULT '', root text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;
CREATE POLICY project_owner ON projects USING (user_id=nullif(current_setting('app.user_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE,DELETE ON projects TO ergo_app;
ALTER TABLE users ADD COLUMN preferences jsonb NOT NULL DEFAULT '{}';
DROP INDEX conversations_one_per_user_idx;
ALTER TABLE conversations ADD COLUMN is_default boolean NOT NULL DEFAULT false,
 ADD COLUMN project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
 ADD COLUMN pinned boolean NOT NULL DEFAULT false,
 ADD COLUMN temporary boolean NOT NULL DEFAULT false,
 ADD COLUMN checkout text;
-- Preserve all pre-migration message and attachment IDs.
UPDATE conversations SET is_default=true;
CREATE UNIQUE INDEX conversations_default ON conversations(user_id) WHERE is_default;
CREATE INDEX project_chats ON conversations(project_id,updated_at DESC);
