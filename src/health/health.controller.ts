import { Controller, Get } from "@nestjs/common";

@Controller("health")
export class HealthController {
  // constructor(private readonly prisma: PrismaService) {}

  @Get()
  live() {
    return { status: "ok" };
  }
}
