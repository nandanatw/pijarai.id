import { Injectable, Logger } from "@nestjs/common";
import { statfs } from "node:fs/promises";

export interface DiskUsage {
  path: string;
  totalBytes: number;
  usedBytes: number;
  usedRatio: number;
}

/**
 * Reports filesystem usage for a path. `statfs` is available in Node 18.15+.
 * Used both for Prometheus metrics and the admin overview so an admin can see
 * when the host is running out of space before writes start failing.
 */
@Injectable()
export class DiskService {
  private readonly logger = new Logger(DiskService.name);

  async usage(path = process.env.DISK_CHECK_PATH ?? "/"): Promise<DiskUsage | null> {
    try {
      const stats = await statfs(path);
      const totalBytes = stats.blocks * stats.bsize;
      const freeBytes = stats.bavail * stats.bsize;
      const usedBytes = totalBytes - freeBytes;
      return {
        path,
        totalBytes,
        usedBytes,
        usedRatio: totalBytes > 0 ? usedBytes / totalBytes : 0,
      };
    } catch (error) {
      this.logger.warn(`Disk statfs failed for ${path}: ${(error as Error).message}`);
      return null;
    }
  }
}
