import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ApiKeyStatus, type CreatedKey } from "@pijarai/types";
import type { UpstreamProvider } from "@pijarai/upstream";
import { PrismaService } from "../prisma";
import { CryptoService } from "../common/crypto.service";
import { generateApiKey, maskApiKey } from "../common/api-key.util";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";

@Injectable()
export class KeysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(UPSTREAM_PROVIDER) private readonly upstream: UpstreamProvider,
  ) {}

  /** Create a customer API key; raw value is returned once. */
  async create(customerId: string, name: string): Promise<{ id: string; key: string; last4: string }> {
    const generated = generateApiKey("live");
    const record = await this.prisma.apiKey.create({
      data: {
        customerId,
        name,
        prefix: generated.prefix,
        keyHash: generated.hash,
        last4: generated.last4,
        status: ApiKeyStatus.ACTIVE,
      },
    });
    return { id: record.id, key: generated.raw, last4: generated.last4 };
  }

  async list(customerId: string) {
    const keys = await this.prisma.apiKey.findMany({
      where: { customerId },
      orderBy: { createdAt: "desc" },
    });
    return keys.map((k) => ({
      id: k.id,
      prefix: k.prefix,
      last4: k.last4,
      name: k.name,
      status: k.status,
      createdAt: k.createdAt.toISOString(),
      revokedAt: k.revokedAt?.toISOString() ?? null,
    }));
  }

  /** Rotate = create new + revoke old (9Router has no rotate endpoint). */
  async rotate(customerId: string, keyId: string) {
    const existing = await this.prisma.apiKey.findFirst({
      where: { id: keyId, customerId },
    });
    if (!existing) throw new NotFoundException("Key not found");
    const created = await this.create(customerId, `${existing.name} (rotated)`);
    await this.prisma.apiKey.update({
      where: { id: existing.id },
      data: { status: ApiKeyStatus.REVOKED, revokedAt: new Date() },
    });
    return created;
  }

  async revoke(customerId: string, keyId: string): Promise<void> {
    const existing = await this.prisma.apiKey.findFirst({ where: { id: keyId, customerId } });
    if (!existing) throw new NotFoundException("Key not found");
    await this.prisma.apiKey.update({
      where: { id: existing.id },
      data: { status: ApiKeyStatus.REVOKED, revokedAt: new Date() },
    });
  }

  async suspend(customerId: string, keyId: string, suspended: boolean): Promise<void> {
    const existing = await this.prisma.apiKey.findFirst({ where: { id: keyId, customerId } });
    if (!existing) throw new NotFoundException("Key not found");
    await this.prisma.apiKey.update({
      where: { id: existing.id },
      data: { status: suspended ? ApiKeyStatus.SUSPENDED : ApiKeyStatus.ACTIVE },
    });
  }

  /**
   * Ensure a mirror 9Router key exists for the customer (created at onboarding,
   * stored encrypted). Idempotent.
   */
  async ensureMirrorKey(customerId: string): Promise<{ nrKeyId: string; key: string }> {
    const existing = await this.prisma.nineRouterKey.findUnique({ where: { customerId } });
    if (existing) {
      return { nrKeyId: existing.nrKeyId, key: this.crypto.decrypt(existing.nrKeyCiphertext) };
    }
    const created: CreatedKey = await this.upstream.createKey({ name: `cust_${customerId}` });
    await this.prisma.nineRouterKey.create({
      data: {
        customerId,
        nrKeyId: created.id,
        nrKeyCiphertext: this.crypto.encrypt(created.key),
      },
    });
    return { nrKeyId: created.id, key: created.key };
  }

  /** Restrict the mirror key's model allow-list to the customer's entitled models. */
  async setMirrorKeyAccess(customerId: string, allow: string[]): Promise<void> {
    const existing = await this.prisma.nineRouterKey.findUnique({ where: { customerId } });
    if (!existing) throw new NotFoundException("Mirror key not found");
    await this.upstream.updateKeyAccess({
      keyId: existing.nrKeyId,
      access: { restricted: true, allow },
    });
  }

  /**
   * Reset the customer's upstream access: delete the existing mirror 9Router key
   * (best-effort) and provision a fresh one. Used when a customer's upstream
   * credentials are compromised or the model allow-list must be rebuilt.
   */
  async resetMirrorKey(customerId: string): Promise<{ nrKeyId: string }> {
    const existing = await this.prisma.nineRouterKey.findUnique({ where: { customerId } });
    if (existing) {
      // Best-effort remote delete; proceed even if the upstream is unreachable.
      await this.upstream.deleteKey(existing.nrKeyId).catch(() => undefined);
      await this.prisma.nineRouterKey.delete({ where: { customerId } });
    }
    const created: CreatedKey = await this.upstream.createKey({ name: `cust_${customerId}` });
    await this.prisma.nineRouterKey.create({
      data: {
        customerId,
        nrKeyId: created.id,
        nrKeyCiphertext: this.crypto.encrypt(created.key),
      },
    });
    return { nrKeyId: created.id };
  }

  /** Resolve the mirror key for gateway use. */
  async getMirrorKey(customerId: string): Promise<string> {
    const existing = await this.prisma.nineRouterKey.findUnique({ where: { customerId } });
    if (!existing) throw new NotFoundException("Mirror key not found");
    return this.crypto.decrypt(existing.nrKeyCiphertext);
  }

  mask(key: string): string {
    return maskApiKey(key);
  }
}
