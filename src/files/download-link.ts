import z from 'zod';

/** What a download route answers: a link that works for a few minutes. */
export const downloadLink = z
  .object({
    url: z.url().describe('Expires after FILE_DOWNLOAD_URL_MINUTES (5 by default).'),
  })
  .meta({ id: 'DownloadLink' });

export type DownloadLink = z.infer<typeof downloadLink>;
