import { Module } from "@nestjs/common";
import { TicketsController, AdminTicketsController } from "./tickets.controller";

@Module({
  controllers: [TicketsController, AdminTicketsController],
})
export class SupportModule {}
