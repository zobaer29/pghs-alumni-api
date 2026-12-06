import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Request, Response } from "express";

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private logger = new Logger("API");
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const request = host.switchToHttp().getRequest<Request>();
    let status = 500;
    let message: string | string[] = "An unexpected server error occurred.";
    if (error instanceof HttpException) {
      status = error.getStatus();
      const body = error.getResponse();
      message =
        typeof body === "string"
          ? body
          : (body as { message?: string | string[] }).message || error.message;
    } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2034") {
        status = 409;
        message = "Another update occurred. Please retry.";
      } else if (error.code === "P2002") {
        status = 409;
        message = "This record already exists.";
      } else if (error.code === "P2025") {
        status = 404;
        message = "Record not found.";
      } else if (error.code === "P2003") {
        status = 409;
        message = "This record is referenced by another record.";
      } else if (["P1001", "P1002", "P2024", "P2037"].includes(error.code)) {
        status = 503;
        message = "Database temporarily unavailable.";
      }
    } else if (error instanceof Prisma.PrismaClientInitializationError) {
      status = 503;
      message = "Database temporarily unavailable.";
    } else if (typeof error === "object" && error !== null && "type" in error) {
      if (error.type === "entity.too.large") {
        status = 413;
        message = "Request body is too large.";
      } else if (error.type === "entity.parse.failed") {
        status = 400;
        message = "Invalid JSON body.";
      }
    }
    if (status >= 500)
      this.logger.error(
        JSON.stringify({
          requestId: response.getHeader("X-Request-Id"),
          method: request.method,
          path: request.path,
          error: error instanceof Error ? error.name : "UnknownError",
          status,
        }),
      );
    response.status(status).json({
      statusCode: status,
      message,
      requestId: response.getHeader("X-Request-Id"),
    });
  }
}
