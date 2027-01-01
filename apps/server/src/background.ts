import { errorMessage, errorReason } from "./errors.ts";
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
  /** Ends when `prepare` has. */
  private ready: Promise<void> = Promise.resolve();

  constructor(name: string, interval: number) {
    this.name = name;
    this.interval = interval;
    this.run = oneAtATime(name, async () => {
      // Someone can ask before the cleaning up is done, and it would delete the new picture.
      await this.ready;
      await this.work();
    });
  }

  protected abstract work(): Promise<void>;

  /** Once, before the first time. Not during one: a new picture is a file first and in the database after. */
  protected async prepare(): Promise<void> {}

  start(): void {
    this.ready = this.prepare().catch((err: unknown) => log.warn(`${this.name}: couldn't clean up first: ${errorMessage(err)}`));
    void this.run();
    this.timer = setInterval(() => void this.run(), this.interval);
    this.timer.unref();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }
}

/** After this many failures in a row a source is down or busy, not the thing asked about odd. */
const GIVE_UP_AFTER = 3;

/**
 * Remembers what failed, until a restart. Those go last the next time, the
 * longest ago first, so a few that always fail never keep the others waiting.
 */
class Failures<Key extends string | number> {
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

/**
 * A background job that goes through a list, one item at a time. The list is
 * asked for again each time: what someone just added goes before the rest of a
 * long import. An item gets one try each time the job runs.
 */
export abstract class ListJob<Item, Key extends string | number> extends BackgroundJob {
  private readonly failed = new Failures<Key>();

  /** What is still to do, in order. */
  protected abstract waiting(): Promise<Item[]>;
  protected abstract keyOf(item: Item): Key;
  /** Does one. Throws when it is worth another try later. */
  protected abstract handle(item: Item): Promise<void>;
  /** For the log, when it failed: "No details yet for record 7". */
  protected abstract failure(item: Item): string;
  /** Who is asked about it. When one is down, the items for another go on. */
  protected sourceOf(_item: Item): string {
    return "";
  }

  protected async work(): Promise<void> {
    await this.handleAll();
  }

  /** Returns how many were done. */
  protected async handleAll(): Promise<number> {
    const tried = new Set<Key>();
    /** In a row, by source. */
    const failures = new Map<string, number>();
    const canTry = (item: Item) => !tried.has(this.keyOf(item)) && (failures.get(this.sourceOf(item)) ?? 0) < GIVE_UP_AFTER;
    let done = 0;
    while (!this.stopped) {
      const item = this.failed.last(await this.waiting(), (one) => this.keyOf(one)).find(canTry);
      if (item === undefined) break;
      const key = this.keyOf(item);
      const source = this.sourceOf(item);
      tried.add(key);
      try {
        await this.handle(item);
        failures.delete(source);
        this.failed.delete(key);
        done++;
      } catch (err) {
        failures.set(source, (failures.get(source) ?? 0) + 1);
        this.failed.add(key);
        log.warn(`${this.failure(item)}: ${errorReason(err)}`);
      }
    }
    return done;
  }
}
