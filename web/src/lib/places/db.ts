import "server-only";
import { db } from "@/db";
import type { StaffActor } from "../permissions";

export { db };
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** What queries accept: the pool or a transaction. */
export type Executor = Db | Tx;

/**
 * Who creates a place. Staff carry their permission actor (from `requireStaff()`), which the service checks
 * against the destination; `approve` ("create and approve") needs `place.approve` there too.
 */
export type CreateActor =
  | { type: "staff"; staff: StaffActor; approve?: boolean }
  | { type: "guest" | "system"; id?: string | null };
