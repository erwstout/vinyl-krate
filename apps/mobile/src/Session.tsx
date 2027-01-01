import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type Api, createApi } from "./api.ts";
import { HomeAssistant } from "./homeAssistant/HomeAssistant.ts";
import { finishLogin, forgetLogin, type Login, revokeLogin, savedLogin } from "./homeAssistant/login.ts";
import { type Kept, keepLists, readKept, showKept } from "./kept.ts";
import { keptFile } from "./keptFile.ts";
import { phone } from "./phone.ts";

interface Session {
  /** Undefined while the saved login is being read; null when nobody is logged in. */
  home: HomeAssistant | null | undefined;
  /** Null without a login. */
  api: Api | null;
  finishLogin: (answer: { code?: string; state?: string }) => Promise<void>;
  /** False when Home Assistant couldn't be told, so the login still works there. */
  logOut: () => Promise<boolean>;
  /** Where the last login was that Home Assistant stopped accepting. Null: there is none. */
  refusedAt: string | null;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [home, setHome] = useState<Session["home"]>();
  /** The same, for what happens later: an answer to an old connection says nothing about a newer login. */
  const current = useRef<Session["home"]>(undefined);
  const [refusedAt, setRefusedAt] = useState<string | null>(null);
  const queries = useQueryClient();

  /** Ends keeping the lists of the current connection. */
  const stopKeeping = useRef(() => {});

  const change = useCallback((next: HomeAssistant | null) => {
    current.current = next;
    setHome(next);
  }, []);

  /** Nothing of the last login stays, on screen or on the phone. */
  const forgetLists = useCallback(() => {
    stopKeeping.current();
    queries.clear();
    try {
      keptFile.remove();
    } catch {
      // Another login replaces it, and never shows what isn't from its own Home Assistant.
    }
    // The pictures say what is in the collection too.
    Promise.all([Image.clearMemoryCache(), Image.clearDiskCache()]).catch(() => {});
  }, [queries]);

  const connect = useCallback(
    (login: Login, kept: Kept | null = null) => {
      const connection = new HomeAssistant(
        phone,
        login,
        () => {
          if (current.current !== connection) return;
          // Kept if it can't be removed: the next start finds out again.
          forgetLogin(phone).catch(() => {});
          setRefusedAt(login.address);
          change(null);
          forgetLists();
        },
        kept?.path,
      );
      if (kept) showKept(queries, kept);
      stopKeeping.current();
      stopKeeping.current = keepLists(queries, keptFile, () => ({ address: login.address, path: connection.path }));
      change(connection);
    },
    [queries, change, forgetLists],
  );

  useEffect(() => {
    savedLogin(phone)
      // It can't be read any more, e.g. after the phone's keys changed.
      .catch(() => null)
      .then(async (login) => {
        const kept = login && (await readKept(keptFile, login.address));
        // Someone can have logged in meanwhile.
        if (current.current !== undefined) return;
        if (login) connect(login, kept);
        else change(null);
      });
  }, [connect, change]);

  const session = useMemo<Session>(
    () => ({
      home,
      api: home ? createApi(home) : null,
      refusedAt,
      finishLogin: async (answer) => {
        const login = await finishLogin(phone, answer);
        forgetLists();
        setRefusedAt(null);
        connect(login);
      },
      logOut: async () => {
        await forgetLogin(phone);
        change(null);
        forgetLists();
        return home ? revokeLogin(phone, home.login) : true;
      },
    }),
    [home, refusedAt, connect, change, forgetLists],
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
