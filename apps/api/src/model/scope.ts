import { AsyncLocalStorage } from "node:async_hooks";
import type { FastifyInstance } from "fastify";
import { withUser } from "../db/pool";
import type { ServerDeps } from "../deps";
import { UUID_PATTERN } from "../routes/uuid";
type Selection = { engine: string; model: string };
type Scope = {
  id: string;
  temporary: boolean;
  selected?: Selection;
  save: (value: Selection) => Promise<void>;
};
export const modelScope = new AsyncLocalStorage<Scope>();
export async function loadScope(
  deps: ServerDeps,
  user: string,
  id: string,
): Promise<Scope> {
  const {
    rows: [row],
  } = await withUser(deps.pool, user, (client) =>
    client.query(
      "SELECT temporary,metadata->'selection' AS selected FROM conversations WHERE id=$1 AND user_id=$2",
      [id, user],
    ),
  );
  if (!row)
    throw Object.assign(new Error("Conversation unavailable"), {
      statusCode: 404,
    });
  return {
    id,
    temporary: row.temporary,
    selected: row.selected,
    async save(this: Scope, value) {
      await withUser(deps.pool, user, (client) =>
        client.query(
          "UPDATE conversations SET metadata=jsonb_set(metadata,'{selection}',$3::jsonb) WHERE id=$1 AND user_id=$2",
          [id, user, value],
        ),
      );
      this.selected = value;
    },
  };
}
export function scopeModels(app: FastifyInstance, deps: ServerDeps) {
  app.addHook("preHandler", (req, reply, done) => {
    const id = (req.query as { chat?: string }).chat;
    if (id === undefined || !req.authUser) return done();
    if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
      void reply.code(400).send({ error: "Invalid conversation" });
      return;
    }
    void loadScope(deps, req.authUser.id, id).then(
      (scope) => modelScope.run(scope, done),
      done,
    );
  });
}
