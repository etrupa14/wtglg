import "server-only";
import { db } from "@/db";

export { db };
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** What queries accept: the pool or a transaction. */
export type Executor = Db | Tx;

export type Actor = {
  type: "staff" | "guest" | "system";
  id?: string | null;
};

/** `approve` is honoured only for staff ("create and approve"). */
export type CreateActor = Actor & { approve?: boolean };
