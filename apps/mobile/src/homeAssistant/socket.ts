import { z } from "@vinylkrate/shared";
import { ConnectionError, parseJson, type Platform, TIMEOUT_MS, understood } from "./platform.ts";

/** Home Assistant's answer to a command it refused. */
export class CommandError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "CommandError";
    this.code = code;
  }
}

/** Home Assistant doesn't accept the access token. The login it came from can still be good: only asking for another token tells. */
export class TokenRefused extends ConnectionError {
  constructor() {
    super("unexpected", "Home Assistant refused the connection. Try again in a minute.");
  }
}

/** Sends one command and returns its result, checked with the schema, or throws a CommandError. */
export type Command = <T extends z.ZodType>(command: { type: string; [field: string]: unknown }, result: T) => Promise<z.output<T>>;

const messageSchema = z.object({
  type: z.string(),
  id: z.number().nullish(),
  success: z.boolean().nullish(),
  result: z.unknown().optional(),
  error: z.object({ code: z.string(), message: z.string() }).nullish(),
});

/**
 * Opens Home Assistant's WebSocket, logs in, runs `work` and closes it again.
 * Ingress sessions can only be asked for here, and nothing else needs it.
 * https://developers.home-assistant.io/docs/api/websocket
 */
export function withSocket<T>(platform: Platform, address: string, accessToken: string, work: (command: Command) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const socket = new platform.WebSocket(`${address.replace(/^http/, "ws")}/api/websocket`);
    const waiting = new Map<number, { resolve: (result: unknown) => void; reject: (err: Error) => void }>();
    let lastId = 0;

    const finish = (settle: () => void) => {
      clearTimeout(timer);
      settle();
      socket.close();
    };
    const fail = (err: Error) => finish(() => reject(err));
    const lost = () => fail(new ConnectionError("unreachable", "The connection to Home Assistant was lost."));
    const timer = setTimeout(lost, platform.timeoutMs ?? TIMEOUT_MS);

    const command: Command = async (message, schema) => {
      const result = await new Promise<unknown>((resolve, reject) => {
        lastId += 1;
        waiting.set(lastId, { resolve, reject });
        socket.send(JSON.stringify({ id: lastId, ...message }));
      });
      return understood(schema, result);
    };

    socket.onerror = lost;
    socket.onclose = lost;
    const receive = (text: string) => {
      const message = understood(messageSchema, parseJson(text));
      if (message.type === "auth_required") {
        socket.send(JSON.stringify({ type: "auth", access_token: accessToken }));
      } else if (message.type === "auth_ok") {
        work(command).then((result) => finish(() => resolve(result)), fail);
      } else if (message.type === "auth_invalid") {
        fail(new TokenRefused());
      } else if (message.type === "result" && message.id != null) {
        const answer = waiting.get(message.id);
        waiting.delete(message.id);
        if (message.success) answer?.resolve(message.result);
        else answer?.reject(new CommandError(message.error?.code ?? "unknown", message.error?.message ?? "Home Assistant refused the command"));
      }
    };
    socket.onmessage = (event) => {
      try {
        receive(String(event.data));
      } catch (err) {
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    };
  });
}
