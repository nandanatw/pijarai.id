import { BadRequestException, HttpStatus, NotFoundException } from "@nestjs/common";
import { AllExceptionsFilter } from "./all-exceptions.filter";

/**
 * The filter must return an OpenAI-compatible envelope and must NOT leak internal
 * messages/stack traces for unhandled errors.
 */
describe("AllExceptionsFilter", () => {
  function makeHost() {
    const reply = {
      sent: false,
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };
    const host = {
      switchToHttp: () => ({ getResponse: () => reply }),
    };
    return { host, reply };
  }

  it("maps an HttpException to a typed envelope", () => {
    const { host, reply } = makeHost();
    new AllExceptionsFilter().catch(new NotFoundException("Tiket tidak ditemukan"), host as never);
    expect(reply.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(reply.send).toHaveBeenCalledWith({
      error: { message: "Tiket tidak ditemukan", type: "not_found_error" },
    });
  });

  it("maps 400 to invalid_request_error", () => {
    const { host, reply } = makeHost();
    new AllExceptionsFilter().catch(new BadRequestException("bad"), host as never);
    expect(reply.send).toHaveBeenCalledWith({
      error: { message: "bad", type: "invalid_request_error" },
    });
  });

  it("never leaks internal messages for unhandled errors", () => {
    const { host, reply } = makeHost();
    new AllExceptionsFilter().catch(new Error("DB password is hunter2"), host as never);
    expect(reply.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    const body = reply.send.mock.calls[0]?.[0] as { error: { message: string } };
    expect(body.error.message).toBe("Internal server error");
    expect(JSON.stringify(body)).not.toContain("hunter2");
  });

  it("does nothing when the reply is already sent", () => {
    const { host, reply } = makeHost();
    reply.sent = true;
    new AllExceptionsFilter().catch(new Error("late"), host as never);
    expect(reply.status).not.toHaveBeenCalled();
  });
});
