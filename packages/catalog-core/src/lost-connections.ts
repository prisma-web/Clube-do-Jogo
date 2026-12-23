import type { EventEmitter } from "node:events";

type ConnectionPool = {
  on(event: "connect", listener: (client: EventEmitter) => void): unknown;
  on(event: "error", listener: () => void): unknown;
};

export function logLostConnection(client: EventEmitter, database: string) {
  client.once("error", ({ code, message }: Error & { code?: string }) =>
    console.error(`${database} connection lost:`, code ?? "no code", message),
  );
  client.on("error", () => {});
}

export function logLostPoolConnections(pool: ConnectionPool, database: string) {
  pool.on("connect", (client) => logLostConnection(client, database));
  pool.on("error", () => {});
}
