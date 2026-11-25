import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse } from "@nestjs/swagger";
import { HealthResponseSchema } from "./health.schema.js";

@Controller("health")
export class HealthController {
  // constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOkResponse({ standardSchema: HealthResponseSchema })
  live() {
    return { status: "ok" };
  }
}
