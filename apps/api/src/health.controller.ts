import { Controller, Get, Header, Inject, ServiceUnavailableException } from "@nestjs/common";
import { DatabaseService } from "./db/database.service.js";

@Controller("health")
export class HealthController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async check() {
    try {
      await this.database.ping();
    } catch {
      throw new ServiceUnavailableException({ status: "unavailable" });
    }
    return { status: "ok" };
  }
}
