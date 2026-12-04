import { Body, Controller, Delete, Get, Param, Post, Put } from "@nestjs/common";
import { IsBoolean, IsString, MinLength } from "class-validator";
import type { AuthUser } from "@pijarai/types";
import { KeysService } from "./keys.service";
import { CurrentUser } from "../auth/auth.guard";

class CreateKeyDto {
  @IsString()
  @MinLength(1)
  name!: string;
}

class SuspendKeyDto {
  @IsBoolean()
  suspended!: boolean;
}

@Controller("me/keys")
export class KeysController {
  constructor(private readonly keys: KeysService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.keys.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateKeyDto) {
    return this.keys.create(user.id, dto.name);
  }

  @Post(":id/rotate")
  rotate(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.keys.rotate(user.id, id);
  }

  @Put(":id/suspend")
  async suspend(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: SuspendKeyDto,
  ) {
    await this.keys.suspend(user.id, id, dto.suspended);
    return { ok: true };
  }

  @Delete(":id")
  async revoke(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.keys.revoke(user.id, id);
    return { ok: true };
  }
}
