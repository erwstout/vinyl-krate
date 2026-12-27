export interface Health {
  status: "ok" | "error";
  version: string;
  db: "ok" | "error";
}
