import type { Request, Response } from 'express';
import { Public } from '@nestjs/authentication';
import { Controller, Get, Req, Res } from '@nestjs/common';
import { serveSignedUrl, Storage } from '@nestjs/storage';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
} from '@nestjs/swagger';

/**
 * Serves the links `StoredFiles.downloadLink()` signs. Public: the signature is
 * the permission, checked by the route that handed out the link. On S3 the links
 * point at the bucket, so this route answers 404.
 */
@Controller('files')
export class FilesController {
  constructor(private readonly storage: Storage) {}

  @ApiOkResponse({
    description: 'The file.',
    content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } },
  })
  @ApiForbiddenResponse({ description: 'The link is invalid or has expired.' })
  @ApiNotFoundResponse({ description: 'The file is gone.' })
  @ApiQuery({ name: 'key', type: String })
  @ApiQuery({ name: 'expires', type: String })
  @ApiQuery({ name: 'signature', type: String })
  @ApiQuery({ name: 'disposition', type: String, required: false })
  @Public()
  @Get()
  serve(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return serveSignedUrl(this.storage.disk('private'), { req, res });
  }
}
