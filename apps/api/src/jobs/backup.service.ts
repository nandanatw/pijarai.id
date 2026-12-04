import { Injectable, Logger } from "@nestjs/common";
import { execFile } from "node:child_process";
import { readdir, stat, unlink } from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const BACKUP_PREFIX = "pijarai-";
const DEFAULT_RETENTION_DAYS = 14;

/**
 * Scheduled PostgreSQL backup via pg_dump. Disabled unless BACKUP_DIR is set.
 * In the production compose the `worker` service mounts a volume at BACKUP_DIR.
 * Old backups are pruned to BACKUP_RETENTION_DAYS (default 14) so the volume
 * does not grow without bound.
 */
@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);

  async backup(): Promise<void> {
    const dir = process.env.BACKUP_DIR;
    const databaseUrl = process.env.DATABASE_URL;
    if (!dir || !databaseUrl) return;

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const target = `${dir}/pijarai-${stamp}.sql`;
    try {
      await execFileAsync("pg_dump", ["--no-owner", "--format=plain", "--file", target, databaseUrl]);
      this.logger.log(`Backup written: ${target}`);
      await this.pruneOldBackups(dir);
    } catch (error) {
      this.logger.error(`Backup failed: ${(error as Error).message}`);
    }
  }

  private async pruneOldBackups(dir: string): Promise<void> {
    const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS ?? DEFAULT_RETENTION_DAYS);
    if (!Number.isFinite(retentionDays) || retentionDays <= 0) return;
    const cutoff = Date.now() - retentionDays * 24 * 3600 * 1000;
    const entries = await readdir(dir).catch(() => [] as string[]);
    for (const name of entries) {
      if (!name.startsWith(BACKUP_PREFIX) || !name.endsWith(".sql")) continue;
      const path = `${dir}/${name}`;
      const info = await stat(path).catch(() => null);
      if (info && info.mtimeMs < cutoff) {
        await unlink(path).catch(() => undefined);
        this.logger.log(`Pruned old backup: ${path}`);
      }
    }
  }
}
