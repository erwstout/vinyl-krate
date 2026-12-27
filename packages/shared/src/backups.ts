export interface BackupInfo {
  name: string;
  bytes: number;
  /** ISO time the file was written. */
  createdAt: string;
}

export interface BackupStatus {
  /** False when the database is not a file (tests). */
  available: boolean;
  /** Newest first. */
  backups: BackupInfo[];
  /** How many are kept. */
  keep: number;
}
