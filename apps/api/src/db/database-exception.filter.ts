import { type ArgumentsHost, Catch, type ExceptionFilter, HttpStatus, Inject, Logger } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";

@Catch(DrizzleQueryError, DatabaseError)
export class DatabaseExceptionFilter implements ExceptionFilter {
  constructor(@Inject(HttpAdapterHost) private readonly adapter: HttpAdapterHost) {}

  catch(_: unknown, host: ArgumentsHost): void {
    // Driver and ORM errors may embed bound parameters from authentication queries.
    Logger.error("Falha em consulta ao PostgreSQL.", DatabaseExceptionFilter.name);
    this.adapter.httpAdapter.reply(host.switchToHttp().getResponse(), {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: "Erro interno.",
    }, HttpStatus.INTERNAL_SERVER_ERROR);
  }
}
