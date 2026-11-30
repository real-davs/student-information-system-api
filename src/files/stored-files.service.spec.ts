import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InMemoryDisk, Storage } from '@nestjs/storage';
import { StoredFiles } from './stored-files.service.js';

describe('StoredFiles', () => {
  const baseUrl = 'http://localhost:3000/api/v1/files';
  let disk: InMemoryDisk;
  let files: StoredFiles;

  beforeEach(() => {
    disk = new InMemoryDisk({ signedUrls: { baseUrl, keys: ['k'.repeat(32)] } });
    const config = { getOrThrow: () => 5 } as unknown as ConfigService;
    files = new StoredFiles(new Storage(new Map([['private', disk]]), 'private'), config);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('links to a file for 5 minutes, downloading it under its name', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T08:00:00.000Z'));
    await disk.put('application-documents/a.pdf', '%PDF-1.4');

    const { url } = await files.downloadLink('application-documents/a.pdf', 'id.pdf');

    expect(url.startsWith(`${baseUrl}?`)).toBe(true);
    expect(new URL(url).searchParams.get('expires')).toBe(String(Date.parse('2026-11-29T08:05:00.000Z') / 1000));
    expect(disk.verifySignedUrl(url)).toMatchObject({
      key: 'application-documents/a.pdf',
      contentDisposition: expect.stringContaining('id.pdf') as unknown,
    });

    vi.setSystemTime(new Date('2026-11-29T08:05:00.000Z'));
    expect(() => disk.verifySignedUrl(url)).toThrow(/expired/);
  });

  it('removes a file', async () => {
    await disk.put('application-documents/a.pdf', '%PDF-1.4');

    await files.remove('application-documents/a.pdf');

    expect(disk.keys()).toEqual([]);
  });

  it('logs a failed removal instead of throwing', async () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    vi.spyOn(disk, 'delete').mockRejectedValue(new Error('disk offline'));

    await expect(files.remove('a.pdf')).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledOnce();
  });
});
