import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";

/**
 * Makes a job that never runs twice at the same time. Asking for it while it
 * runs makes it run once more after, for what came too late for this time.
 * `name` is for the log. The job's result never rejects.
 */
export function oneAtATime(name: string, job: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | null = null;
  let again = false;
  return function run(): Promise<void> {
    if (running) again = true;
    running ??= job()
      .catch((err: unknown) => log.error(`${name} failed: ${errorMessage(err)}`))
      .finally(() => {
        running = null;
        if (again) {
          again = false;
          return run();
        }
      });
    return running;
  };
}

/** Work that nobody waits for: now, at every interval and whenever `run` is called. */
export abstract class BackgroundJob {
  /** Does everything still to do. Never rejects. */
  readonly run: () => Promise<void>;
  protected stopped = false;
  private readonly name: string;
  private readonly interval: number;
  private timer: NodeJS.Timeout | null = null;

  constructor(name: string, interval: number) {
    this.name = name;
    this.interval = interval;
    this.run = oneAtATime(name, () => this.work());
  }

  protected abstract work(): Promise<void>;

  /** Once, before the first time. Not during one: a new picture is a file first and in the database after. */
  protected async prepare(): Promise<void> {}

  start(): void {
    void this.prepare()
      .catch((err: unknown) => log.warn(`${this.name}: couldn't clean up first: ${errorMessage(err)}`))
      .then(() => this.run());
    this.timer = setInterval(() => void this.run(), this.interval);
    this.timer.unref();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }
}

/** After this many failures in a row a source is down or busy, not the thing asked about odd. */
export const GIVE_UP_AFTER = 3;

/**
 * Remembers what failed, until a restart. Those go last the next time, the
 * longest ago first, so a few that always fail never keep the others waiting.
 */
export class Failures<Key extends string | number> {
  private readonly keys = new Set<Key>();

  add(key: Key): void {
    this.keys.delete(key);
    this.keys.add(key);
  }

  delete(key: Key): void {
    this.keys.delete(key);
  }

  last<T>(waiting: T[], keyOf: (item: T) => Key): T[] {
    const byKey = new Map(waiting.map((item) => [keyOf(item), item]));
    return [...waiting.filter((item) => !this.keys.has(keyOf(item))), ...[...this.keys].flatMap((key) => byKey.get(key) ?? [])];
  }
}
