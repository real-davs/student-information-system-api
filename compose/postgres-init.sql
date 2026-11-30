-- Runs once, when the volume is first created. `pnpm test:pg` empties this
-- database, so it's never the one you develop against.
CREATE DATABASE sis_test OWNER sis;
