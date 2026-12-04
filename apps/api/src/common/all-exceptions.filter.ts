import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { FastifyReply } from "fastify";

/**
 * Global exception filter. Guarantees an OpenAI-compatible error envelope and,
 * critically, never leaks internal error messages/stack traces for unhandled
 * (non-HttpException) errors — those are logged server-side and returned as a
 * generic 500.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger("Exception");

  catch(exception: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    if (reply.sent) return;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const message =
        typeof response === "string"
          ? response
          : ((response as { message?: unknown }).message ?? exception.message);
      reply.status(status).send({
        error: {
          message: Array.isArray(message) ? message.join("; ") : message,
          type: httpStatusType(status),
        },
      });
      return;
    }

    // Unhandled: log full detail, return a generic message.
    this.logger.error(
      `Unhandled error: ${(exception as Error)?.message}`,
      (exception as Error)?.stack,
    );
    reply.status(HttpStatus.INTERNAL_SERVER_ERROR).send({
      error: { message: "Internal server error", type: "internal_error" },
    });
  }
}

function httpStatusType(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return "invalid_request_error";
    case HttpStatus.UNAUTHORIZED:
      return "authentication_error";
    case HttpStatus.FORBIDDEN:
      return "permission_error";
    case HttpStatus.NOT_FOUND:
      return "not_found_error";
    case HttpStatus.TOO_MANY_REQUESTS:
      return "rate_limit_exceeded";
    case HttpStatus.PAYMENT_REQUIRED:
      return "insufficient_balance";
    default:
      return "api_error";
  }
}
