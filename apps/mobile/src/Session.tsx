import { useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { type Api, createApi } from "./api.ts";
import { HomeAssistant } from "./homeAssistant/HomeAssistant.ts";
import { finishLogin, savedLogin } from "./homeAssistant/login.ts";
import { phone } from "./phone.ts";

interface Session {
  /** Undefined while the saved login is being read; null when nobody is logged in. */
  home: HomeAssistant | null | undefined;
  /** Null without a login. */
  api: Api | null;
  finishLogin: (answer: { code?: string; state?: string }) => Promise<void>;
  logOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [home, setHome] = useState<Session["home"]>();
  const queries = useQueryClient();

  useEffect(() => {
    savedLogin(phone).then(
      (login) => setHome((now) => now ?? (login && new HomeAssistant(phone, login))),
      // The saved login can't be read any more, e.g. after the phone's keys changed.
      () => setHome((now) => now ?? null),
    );
  }, []);

  const session = useMemo<Session>(
    () => ({
      home,
      api: home ? createApi(home) : null,
      finishLogin: async (answer) => {
        const login = await finishLogin(phone, answer);
        queries.clear();
        setHome(new HomeAssistant(phone, login));
      },
      logOut: async () => {
        setHome(null);
        queries.clear();
        await home?.logOut();
      },
    }),
    [home, queries],
  );
  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs a SessionProvider");
  return session;
}

/** The connection to the server, for screens that only show when someone is logged in. */
export function useConnection(): { home: HomeAssistant; api: Api } {
  const { home, api } = useSession();
  if (!home || !api) throw new Error("This screen needs a login");
  return { home, api };
}
