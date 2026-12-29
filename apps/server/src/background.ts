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
