import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Sign-in emails are normally sent without waiting (response time must not reveal who is staff).
 * An invite is different: the caller is an admin who needs to know if the email failed. Code run
 * through `awaitingDelivery` makes the magic-link hook await the send and throw on failure.
 */
const store = new AsyncLocalStorage<{ awaitSend: true }>();

export const awaitingDelivery = <T>(fn: () => Promise<T>): Promise<T> => store.run({ awaitSend: true }, fn);
export const mustAwaitDelivery = () => store.getStore()?.awaitSend === true;
