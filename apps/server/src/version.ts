/** Set at build time by tsup; falls back to "dev" when run from source. */
declare const __VINYLKRATE_VERSION__: string | undefined;

export const version: string = typeof __VINYLKRATE_VERSION__ === "string" ? __VINYLKRATE_VERSION__ : "dev";
