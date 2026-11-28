## Summary

<!-- What does this PR do, and why? Link related issues, e.g. Closes #123 -->

## Type of change

<!-- Match the conventional commit types used in this repo. -->

- [ ] feat: new feature
- [ ] fix: bug fix
- [ ] refactor: no behavior change
- [ ] chore / build / ci / docs
- [ ] Breaking change

## Changes

<!-- Key changes, one bullet each. Mention new dependencies or config. -->

-

## API / Schema impact

<!-- Delete if not applicable. -->

- [ ] New or changed endpoints are documented in OpenAPI (Zod schema registered with `.meta({ id })`)
- [ ] Schema changed → `pnpm database:generate` run, SQL reviewed and committed
- [ ] Migration included

## How to test

<!-- Steps for the reviewer, or commands run. -->

## Checklist

<!-- CI runs format, lint, type-check, tests and build; run them locally first. -->

- [ ] `pnpm format:check` and `pnpm lint` pass
- [ ] `pnpm test` passes (new behavior is covered by focused tests)
- [ ] `pnpm build` succeeds
- [ ] No secrets or `.env` values committed
