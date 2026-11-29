// Usage: pnpm build && pnpm roles:grant <email> <role>
import { NestFactory } from "@nestjs/core";
import z from "zod";
import { AppModule } from "../app.module.js";
import { role } from "../lib/enums/role.js";
import { UserRolesService } from "../users/user-roles.service.js";
import { UsersRepository } from "../users/users.repository.js";

const args = z
  .tuple([z.email(), z.enum(role)])
  .safeParse(process.argv.slice(2));

if (!args.success) {
  console.error(
    `Usage: pnpm roles:grant <email> <${Object.values(role).join("|")}>`,
  );
  process.exit(1);
}
const [email, granted] = args.data;

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ["error"],
});
try {
  const found = await app.get(UsersRepository).findByEmail(email);
  if (!found) throw new Error(`No account for ${email}. Sign up first.`);

  const user = await app.get(UserRolesService).grant(found.id, granted);
  console.log(`${user.email} now has: ${user.roles.join(", ")}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await app.close();
}
