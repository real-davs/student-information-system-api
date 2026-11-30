import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Storage } from '@nestjs/storage';
import type { DownloadLink } from './download-link.js';

/** The private disk's files, for services: download links and removal. */
@Injectable()
export class StoredFiles {
  private readonly logger = new Logger(StoredFiles.name);

  constructor(
    private readonly storage: Storage,
    private readonly config: ConfigService,
  ) {}

  /**
   * A short-lived link that downloads the file as `filename`. Check the caller's
   * permission first: anyone holding the link can use it until it expires.
   */
  async downloadLink(key: string, filename: string): Promise<DownloadLink> {
    const minutes = this.config.getOrThrow<number>('storage.downloadUrlMinutes');

    return { url: await this.disk().signedUrl(key, { expiresIn: `${minutes}m`, filename }) };
  }

  /**
   * Deletes a file whose row is gone, or was never written. Call it after the
   * commit: a rolled-back delete must keep its file. Best effort, since the
   * request has already succeeded or failed for its own reason: a failure is
   * logged, not thrown.
   */
  async remove(key: string): Promise<void> {
    try {
      await this.disk().delete(key);
    } catch (error) {
      this.logger.error(
        `Could not delete the stored file ${key}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private disk() {
    return this.storage.disk('private');
  }
}
