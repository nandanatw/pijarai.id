import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Res,
} from "@nestjs/common";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import type { FastifyReply } from "fastify";
import type { Queue } from "bullmq";
import { CustomerRole, StaffPermission } from "@pijarai/types";
import { RequirePermission, Roles } from "../auth/auth.guard";
import { JobName } from "../jobs/queue.constants";
import { JOBS_QUEUE_TOKEN } from "../jobs/queue.module";

const BACKUP_PREFIX = "pijarai-";
// Strict name shape: prevents any path traversal via the route param.
const BACKUP_NAME = /^pijarai-[0-9A-Za-z._-]+\.sql$/;

/**
 * Lets an admin list, trigger, and download the nightly pg_dump files. Files
 * live in the `backups` volume, which compose mounts read-only into the api
 * container at BACKUP_DIR. Download is streamed so large dumps never load into
 * memory. Triggering enqueues the job for the worker container (the api process
 * does not run jobs itself).
 */
@Controller("admin/backups")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.BACKUPS_MANAGE)
export class AdminBackupController {
  constructor(@Inject(JOBS_QUEUE_TOKEN) private readonly queue: Queue) {}

  private get dir(): string {
    return process.env.BACKUP_DIR ?? "/backups";
  }

  @Get()
  async list() {
    let entries: string[];
    try {
      entries = await readdir(this.dir);
    } catch {
      return { dir: this.dir, items: [] };
    }
    const items = await Promise.all(
      entries
        .filter((name) => name.startsWith(BACKUP_PREFIX) && name.endsWith(".sql"))
        .map(async (name) => {
          const info = await stat(`${this.dir}/${name}`).catch(() => null);
          return {
            name,
            sizeBytes: info?.size ?? 0,
            createdAt: info ? info.mtime.toISOString() : null,
          };
        }),
    );
    items.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    return { dir: this.dir, items };
  }

  /** Enqueue an on-demand backup; the worker performs the dump asynchronously. */
  @Post("run")
  async run() {
    await this.queue.add(JobName.BACKUP, {}, { jobId: `${JobName.BACKUP}-manual-${Date.now()}` });
    return { queued: true };
  }

  @Get(":name")
  async download(@Param("name") name: string, @Res() reply: FastifyReply) {
    if (!BACKUP_NAME.test(name)) {
      throw new NotFoundException("Backup tidak ditemukan");
    }
    const path = `${this.dir}/${name}`;
    const info = await stat(path).catch(() => null);
    if (!info || !info.isFile()) {
      throw new NotFoundException("Backup tidak ditemukan");
    }
    reply
      .header("content-type", "application/sql")
      .header("content-disposition", `attachment; filename="${name}"`)
      .header("content-length", String(info.size));
    return reply.send(createReadStream(path));
  }
}
