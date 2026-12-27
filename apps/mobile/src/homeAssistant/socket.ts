import { ConnectionError, type Platform } from "./platform.ts";

/** Home Assistant's answer to a command it refused. */
export class CommandError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "CommandError";
    this.code = code;
  }
}

/** Sends one command and returns its result, or throws a CommandError. */
export type Command = <T>(command: { type: string; [field: string]: unknown }) => Promise<T>;

interface Message {
  type: string;
  id?: number;
  success?: boolean;
  result?: unknown;
  error?: { code: string; message: string };
}

const TIMEOUT_MS = 15_000;

/**
 * Opens Home Assistant's WebSocket, logs in, runs `work` and closes it again.
 * Ingress sessions can only be asked for here, and nothing else needs it.
 * https://developers.home-assistant.io/docs/api/websocket
 */
export function withSocket<T>(platform: Platform, address: string, accessToken: string, work: (command: Command) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const socket = new platform.WebSocket(`${address.replace(/^http/, "ws")}/api/websocket`);
    const waiting = new Map<number, { resolve: (result: never) => void; reject: (err: Error) => void }>();
    let lastId = 0;

    const finish = (settle: () => void) => {
      clearTimeout(timer);
      settle();
      socket.close();
    };
    const fail = (err: Error) => finish(() => reject(err));
    const lost = () => fail(new ConnectionError("unreachable", "The connection to Home Assistant was lost."));
    const timer = setTimeout(lost, TIMEOUT_MS);

    const command: Command = (message) =>
      new Promise((resolve, reject) => {
        lastId += 1;
        waiting.set(lastId, { resolve, reject });
        socket.send(JSON.stringify({ id: lastId, ...message }));
      });

    socket.onerror = lost;
    socket.onclose = lost;
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (message.type === "auth_required") {
        socket.send(JSON.stringify({ type: "auth", access_token: accessToken }));
      } else if (message.type === "auth_ok") {
        work(command).then((result) => finish(() => resolve(result)), fail);
      } else if (message.type === "auth_invalid") {
        fail(new ConnectionError("login", "Home Assistant no longer accepts this login. Log in again."));
      } else if (message.type === "result" && message.id !== undefined) {
        const answer = waiting.get(message.id);
        waiting.delete(message.id);
        if (message.success) answer?.resolve(message.result as never);
        else answer?.reject(new CommandError(message.error?.code ?? "unknown", message.error?.message ?? "Home Assistant refused the command"));
      }
    };
  });
}
