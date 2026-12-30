import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { afterChange } from "../src/afterChange.ts";

/** A client with the records on screen. Each answer comes when the test gives it. */
function onScreen(loaded?: string[]) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  if (loaded) queries.setQueryData(["records"], loaded, { updatedAt: 1 });
  const answers: ((records: string[]) => void)[] = [];
  const queryFn = () => new Promise<string[]>((resolve) => answers.push(resolve));
  new QueryObserver(queries, { queryKey: ["records"], queryFn }).subscribe(() => {});
  return { queries, answers, shown: () => queries.getQueryData<string[]>(["records"]) };
}

it("doesn't take an answer from before the change for a new one, not even the first", async () => {
  const { queries, answers, shown } = onScreen();
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  await afterChange(queries);
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  answers[0]?.(["old"]);
  answers[1]?.(["old", "new"]);
  await vi.waitFor(() => expect(shown()).toEqual(["old", "new"]));
});

it("shows the change until the lists are in again", async () => {
  const { queries, answers, shown } = onScreen(["old"]);
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  await afterChange(queries, () => queries.setQueryData(["records"], ["changed"]));
  answers[0]?.(["old"]);
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  expect(shown()).toEqual(["changed"]);
  answers[1]?.(["changed", "by the server"]);
  await vi.waitFor(() => expect(shown()).toHaveLength(2));
});
