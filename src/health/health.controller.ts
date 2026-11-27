import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse } from "@nestjs/swagger";
import { HealthResponseSchema } from "./health.schema.js";
import { Public } from "@nestjs/authentication";

@Controller("health")
export class HealthController {
  // constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOkResponse({ standardSchema: HealthResponseSchema })
  live() {
    return { status: "ok" };
  }
}
