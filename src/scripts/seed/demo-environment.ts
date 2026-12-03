const allowed = ['local', 'development', 'test', 'staging'];

/** Throws in production, or any environment it doesn't know: the demo logins share a known password. */
export const requireDemoEnvironment = (environment: string | undefined): void => {
  // As everywhere in the app, an empty NODE_ENV means development.
  if (allowed.includes(environment || 'development')) return;

  throw new Error(
    `Demo data is only for ${allowed.join(', ')}, and NODE_ENV is "${environment}". Nothing was seeded.`,
  );
};
