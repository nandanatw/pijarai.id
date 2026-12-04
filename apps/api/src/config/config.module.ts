import { Global, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { loadConfig } from "./configuration";

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [loadConfig],
      envFilePath: [".env", "../../.env"],
    }),
  ],
  exports: [ConfigModule],
})
export class AppConfigModule {}
