import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { IsIn, IsString, MinLength } from "class-validator";
import {
  CustomerRole,
  StaffPermission,
  SupportTicketPriority,
  SupportTicketStatus,
  type AuthUser,
} from "@pijarai/types";
import { PrismaService } from "../prisma";
import { CurrentUser, RequirePermission, Roles } from "../auth/auth.guard";

class CreateTicketDto {
  @IsString()
  @MinLength(3)
  subject!: string;

  @IsString()
  @MinLength(3)
  message!: string;

  @IsIn([SupportTicketPriority.LOW, SupportTicketPriority.NORMAL, SupportTicketPriority.HIGH, SupportTicketPriority.URGENT])
  priority: SupportTicketPriority = SupportTicketPriority.NORMAL;
}

class ReplyDto {
  @IsString()
  @MinLength(1)
  message!: string;
}

class SetTicketStatusDto {
  @IsIn([
    SupportTicketStatus.OPEN,
    SupportTicketStatus.PENDING,
    SupportTicketStatus.RESOLVED,
    SupportTicketStatus.CLOSED,
  ])
  status!: SupportTicketStatus;
}

@Controller("me/tickets")
export class TicketsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const tickets = await this.prisma.supportTicket.findMany({
      where: { customerId: user.id },
      orderBy: { createdAt: "desc" },
      include: { messages: { orderBy: { createdAt: "asc" } }, _count: { select: { messages: true } } },
    });
    return tickets.map((t) => ({
      id: t.id,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      messageCount: t._count.messages,
    }));
  }

  @Get(":id")
  async detail(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const ticket = await this.prisma.supportTicket.findFirst({
      where: { id, customerId: user.id },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    if (!ticket) throw new NotFoundException("Tiket tidak ditemukan");
    return {
      id: ticket.id,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      createdAt: ticket.createdAt.toISOString(),
      messages: ticket.messages.map((m) => ({
        id: m.id,
        authorId: m.authorId,
        mine: m.authorId === user.id,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateTicketDto) {
    const ticket = await this.prisma.supportTicket.create({
      data: {
        customerId: user.id,
        subject: dto.subject,
        priority: dto.priority,
        messages: { create: { authorId: user.id, body: dto.message } },
      },
    });
    return { id: ticket.id };
  }

  @Post(":id/reply")
  async reply(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: ReplyDto) {
    const ticket = await this.prisma.supportTicket.findFirst({ where: { id, customerId: user.id } });
    if (!ticket) throw new NotFoundException("Tiket tidak ditemukan");
    await this.prisma.ticketMessage.create({
      data: { ticketId: id, authorId: user.id, body: dto.message },
    });
    await this.prisma.supportTicket.update({
      where: { id },
      data: { updatedAt: new Date(), status: SupportTicketStatus.OPEN },
    });
    return { ok: true };
  }
}

@Controller("admin/support")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.SUPPORT_MANAGE)
export class AdminTicketsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(":id")
  async detail(@Param("id") id: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id },
      include: { messages: { orderBy: { createdAt: "asc" } }, customer: true },
    });
    if (!ticket) throw new NotFoundException("Tiket tidak ditemukan");
    return {
      id: ticket.id,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      customer: { id: ticket.customer.id, email: ticket.customer.email, name: ticket.customer.name },
      messages: ticket.messages.map((m) => ({
        id: m.id,
        authorId: m.authorId,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  @Post(":id/reply")
  async reply(@CurrentUser() admin: AuthUser, @Param("id") id: string, @Body() dto: ReplyDto) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException("Tiket tidak ditemukan");
    await this.prisma.ticketMessage.create({
      data: { ticketId: id, authorId: admin.id, body: dto.message },
    });
    await this.prisma.supportTicket.update({
      where: { id },
      data: { updatedAt: new Date(), assignedAdminId: admin.id, status: SupportTicketStatus.PENDING },
    });
    return { ok: true };
  }

  @Patch(":id/status")
  async setStatus(@Param("id") id: string, @Body() dto: SetTicketStatusDto) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException("Tiket tidak ditemukan");
    await this.prisma.supportTicket.update({ where: { id }, data: { status: dto.status } });
    return { ok: true };
  }
}
