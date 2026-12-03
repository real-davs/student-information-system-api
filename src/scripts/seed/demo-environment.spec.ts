import { requireDemoEnvironment } from './demo-environment.js';

describe('requireDemoEnvironment', () => {
  it.each([undefined, '', 'local', 'development', 'test', 'staging'])('allows %j', (environment) => {
    expect(() => requireDemoEnvironment(environment)).not.toThrow();
  });

  it.each(['production', 'prod'])('refuses %j', (environment) => {
    expect(() => requireDemoEnvironment(environment)).toThrow('Nothing was seeded');
  });
});
