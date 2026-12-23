import { z } from 'zod';

// When a schema is made, Zod tries whether it may run code made from a string. The Content Security Policy blocks that
// and reports a violation, so Zod is told not to try. This file is imported before every file that makes a schema, and
// package.json names it under `sideEffects`, or the build would leave it out.
z.config({ jitless: true });
