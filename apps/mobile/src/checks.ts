import { connectionSchema, echoSchema } from "@vinylkrate/shared";
import { type Api, json } from "./api.ts";
import type { HomeAssistant } from "./homeAssistant/HomeAssistant.ts";

export interface Check {
  label: string;
  /** Returns what to show when it went well. */
  run: () => Promise<string>;
}

const SAMPLE = "Zoë’s crate 音楽";

/** Everything the app will need from the connection, except images: those are checked by showing one. */
export const connectionChecks = (home: HomeAssistant, api: Api): Check[] => [
  {
    label: "Read from the server",
    run: async () => {
      const { user, version } = connectionSchema.parse(await json(await api.connection.$get()));
      return `Server ${version} knows you as ${user.name}`;
    },
  },
  {
    label: "Write to the server",
    run: async () => {
      const { text } = echoSchema.parse(await json(await api.connection.echo.$post({ json: { text: SAMPLE } })));
      if (text !== SAMPLE) throw new Error(`Sent “${SAMPLE}” but “${text}” arrived`);
      return "Arrived unchanged";
    },
  },
  {
    label: "Recover from an expired session",
    run: async () => {
      home.spoilSession();
      await json(await api.connection.$get());
      return "Got a new one by itself";
    },
  },
];
