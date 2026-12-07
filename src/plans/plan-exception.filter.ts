import { Catch, type ExceptionFilter, HttpException } from "@nestjs/common";
import type { ArgumentsHost } from "@nestjs/common";
import { PlanNotFoundError } from "@arcanetech/privacy-sdk-automatization-service";
import type { Response } from "express";

@Catch()
export class PlanExceptionFilter implements ExceptionFilter {
  constructor(private readonly serviceScalar: string) {}

  catch(error: unknown, host: ArgumentsHost): void {
    if (error instanceof HttpException) {
      const response = host.switchToHttp().getResponse<Response>();
      response.status(error.getStatus()).send(error.message);
      return;
    }
    const response = host.switchToHttp().getResponse<Response>();
    const message = thrownMessage(error);
    const status = error instanceof PlanNotFoundError ? 404 : 400;
    response.status(status).type("text/plain").send(this.safe(message));
  }

  private safe(message: string): string {
    return message.includes(this.serviceScalar) ? "Request failed" : message;
  }
}

function thrownMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string" && error.length > 0) {
    return error;
  }
  return "Request failed";
}
