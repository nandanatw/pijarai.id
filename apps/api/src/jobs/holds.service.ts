import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma";

/** Expire stale ACTIVE holds so their reserved tokens are released. */
@Injectable()
export class HoldsService {
  private readonly logger = new Logger(HoldsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async expireStaleHolds(): Promise<number> {
    const result = await this.prisma.balanceHold.updateMany({
      where: { status: "ACTIVE", expiresAt: { lt: new Date() } },
      data: { status: "EXPIRED", settledAt: new Date() },
    });
    if (result.count > 0) this.logger.warn(`Expired ${result.count} stale hold(s)`);
    return result.count;
  }
}
