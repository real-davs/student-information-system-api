import type { TestProject } from 'vitest/node';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { migrationsFolder } from './test-database.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** A PGlite data directory, as a tar file, with every migration applied. */
    pgliteTemplate: string;
  }
}

const cacheFolder = join(import.meta.dirname, '../../node_modules/.cache/pglite-template');

/** Changes whenever a migration is added, removed or edited. */
function migrationsHash() {
  const hash = createHash('sha256');
  const files = readdirSync(migrationsFolder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .toSorted();
  for (const file of files) {
    hash
      .update(relative(migrationsFolder, file))
      .update('\0')
      .update(readFileSync(file))
      .update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

/**
 * Starting PGlite runs initdb, which takes seconds. Do it once, apply the migrations and
 * save the data directory; each test file then restores that copy in a fraction of the time.
 */
export default async function setup(project: TestProject) {
  const template = join(cacheFolder, `${migrationsHash()}.tar`);

  if (!existsSync(template)) {
    const client = new PGlite();
    await migrate(drizzle({ client }), { migrationsFolder });
    const dump = await client.dumpDataDir('none');
    await client.close();

    mkdirSync(cacheFolder, { recursive: true });
    // Write then rename, so a run started in parallel never reads half a file.
    const partial = `${template}.${process.pid}.partial`;
    writeFileSync(partial, Buffer.from(await dump.arrayBuffer()));
    renameSync(partial, template);
  }

  project.provide('pgliteTemplate', template);
}
