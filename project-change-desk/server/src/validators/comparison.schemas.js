import { z } from 'zod';

const versionNumber = (name) =>
  z
    .number({ error: `${name} must be a number` })
    .int({ error: `${name} must be a whole number` })
    .min(1, { error: `${name} must be 1 or higher` });

// POST /api/projects/:projectId/compare
// .strict(): ANY other field (e.g. "content", "organisationId") is rejected,
// so document text can only ever come from the database.
export const compareSchema = z
  .object({
    oldVersion: versionNumber('oldVersion'),
    newVersion: versionNumber('newVersion'),
  })
  .strict()
  .superRefine(({ oldVersion, newVersion }, ctx) => {
    if (oldVersion === newVersion) {
      ctx.addIssue({ code: 'custom', path: ['newVersion'], message: 'Choose two different versions' });
    } else if (oldVersion > newVersion) {
      ctx.addIssue({ code: 'custom', path: ['oldVersion'], message: 'oldVersion must be lower than newVersion' });
    }
  });
