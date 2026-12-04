import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/**
 * AES-256-GCM encryption for secrets at rest (NineRouterKey, ProviderConfig).
 * Ciphertext format: base64(iv).base64(tag).base64(payload)
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor(config: ConfigService) {
    const raw = config.get<string>("encryptionKey") ?? process.env.ENCRYPTION_KEY ?? "";
    // Derive a stable 32-byte key from whatever length secret is provided.
    this.key =
      raw.length === 44 ? Buffer.from(raw, "base64") : createHash("sha256").update(raw).digest();
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
  }

  decrypt(ciphertext: string): string {
    const [ivB64, tagB64, payloadB64] = ciphertext.split(".");
    if (!ivB64 || !tagB64 || !payloadB64) throw new Error("Invalid ciphertext format");
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(payloadB64, "base64")),
      decipher.final(),
    ]).toString("utf8");
  }
}
