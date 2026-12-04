import { Controller, Get } from "@nestjs/common";
import { PrismaService } from "../prisma";

@Controller("me/models")
export class CustomerModelsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    const models = await this.prisma.model.findMany({
      where: { enabled: true },
      orderBy: { upstreamModelId: "asc" },
    });
    return models.map((m) => ({
      id: m.upstreamModelId,
      provider: m.provider,
      displayName: m.displayName,
      tier: m.tier,
      contextWindow: m.contextWindow,
      maxOutput: m.maxOutput,
    }));
  }
}
