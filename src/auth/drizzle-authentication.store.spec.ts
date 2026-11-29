import { AuthenticationStorage } from "@nestjs/authentication";
import { authenticationStoreContract } from "@nestjs/authentication/testing";
import { createTestDatabase } from "../../tests/helpers/test-database.js";
import { DrizzleAuthenticationStore } from "./drizzle-authentication.store.js";

/** A small limit, so the contract can fill the table. */
class CappedStore extends DrizzleAuthenticationStore {
  protected override readonly maxPending = 3;
}

describe("DrizzleAuthenticationStore", () => {
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  // The package's own tests for the rules each store method must follow.
  const cases = authenticationStoreContract(
    async () => {
      await testDatabase.clear();
      const store = new CappedStore(
        testDatabase.database,
        new AuthenticationStorage(),
      );
      return { sessions: store, emailTokens: store };
    },
    { contracts: ["sessions", "emailTokens"], concurrent: true, maxPending: 3 },
  );

  for (const contractCase of cases) {
    // The package's case does the asserting.
    // oxlint-disable-next-line vitest/expect-expect, vitest/valid-title
    it(contractCase.name, async () => {
      await contractCase.run();
    });
  }
});
