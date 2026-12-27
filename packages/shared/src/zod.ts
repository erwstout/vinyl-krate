import { z } from "zod";

// No `new Function`: the phone's JavaScript engine (Hermes) can't run it. Every
// schema file imports z from here so this runs before any schema is built.
z.config({ jitless: true });

export { z };
