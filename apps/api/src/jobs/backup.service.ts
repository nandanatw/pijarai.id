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
 *
 * Offsite copy: if BACKUP_UPLOAD_CMD is set it runs via `sh -c` with the dump
 * path in the `BACKUP_FILE` env var (e.g. `rclone copy "$BACKUP_FILE" remote:`).
 * When BACKUP_REQUIRE_UPLOAD=true, local pruning only runs after a successful
 * upload so a failed offsite copy cannot lose the only copy. Old local backups
 * are otherwise pruned to BACKUP_RETENTION_DAYS (default 14).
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

      const uploaded = await this.upload(target);
      const requireUpload = (process.env.BACKUP_REQUIRE_UPLOAD ?? "false") === "true";
      if (requireUpload && !uploaded) {
        this.logger.error("Upload required but failed or unconfigured; skipping local prune");
        return;
      }
      await this.pruneOldBackups(dir);
    } catch (error) {
      this.logger.error(`Backup failed: ${(error as Error).message}`);
    }
  }

  /** Runs the optional upload command. Returns true when it is unset (no-op) or succeeds. */
  private async upload(file: string): Promise<boolean> {
    const cmd = process.env.BACKUP_UPLOAD_CMD;
    if (!cmd) return true;
    try {
      // Run through a shell so operators can use flags, pipes, and env expansion.
      await execFileAsync("/bin/sh", ["-c", cmd], { env: { ...process.env, BACKUP_FILE: file } });
      this.logger.log(`Backup uploaded offsite: ${file}`);
      return true;
    } catch (error) {
      this.logger.error(`Offsite upload failed: ${(error as Error).message}`);
      return false;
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
