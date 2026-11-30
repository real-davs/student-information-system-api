import { FileInterceptor } from '@nestjs/platform-express';
import { uploadToDisk } from '@nestjs/storage';
import { randomUUID } from 'node:crypto';

const MB = 1024 * 1024;

/**
 * What each kind of upload accepts. The type is the one detected from the
 * file's bytes, never the client's claim, so a renamed file is refused (415)
 * before anything is written; a file over the size is refused with a 413.
 */
export const fileKind = {
  /** Application documents and requirement uploads. */
  document: {
    contentTypes: ['application/pdf', 'image/png', 'image/jpeg'],
    maxBytes: 5 * MB,
  },
  /** Never SVG, which can carry scripts. `uploadToDisk()` can't detect it anyway. */
  logo: {
    contentTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 2 * MB,
  },
} as const satisfies Record<string, { contentTypes: readonly string[]; maxBytes: number }>;

export type FileKind = (typeof fileKind)[keyof typeof fileKind];

/** The key prefix of each kind of record's files. */
export const fileFolder = {
  applicationDocuments: 'application-documents',
  requirementUploads: 'requirement-uploads',
  departmentLogos: 'department-logos',
} as const;

export type FileFolder = (typeof fileFolder)[keyof typeof fileFolder];

/**
 * The interceptor that stores the `field` upload on the private disk at
 * `{folder}/{uuid}{extension}`. The handler gets a `StoredUpload`, and must
 * delete its key when it refuses the request.
 */
export const acceptUpload = (kind: FileKind, folder: FileFolder, field = 'file') =>
  FileInterceptor(field, {
    storage: uploadToDisk({
      disk: 'private',
      contentTypes: [...kind.contentTypes],
      key: ({ extension }) => `${folder}/${randomUUID()}${extension}`,
    }),
    limits: { fileSize: kind.maxBytes, files: 1 },
  });
