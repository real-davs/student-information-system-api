import type { NestExpressApplication } from '@nestjs/platform-express';
import { Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { InMemoryDisk, StorageModule, type StoredUpload } from '@nestjs/storage';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { acceptUpload, fileFolder, fileKind } from './file-kinds.js';

const PDF = Buffer.from('%PDF-1.4\n%test\n');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
const WEBP = Buffer.concat([Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1'), Buffer.alloc(24)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

@Controller()
class UploadsController {
  @Post('documents')
  @UseInterceptors(acceptUpload(fileKind.document, fileFolder.applicationDocuments))
  document(@UploadedFile() file: StoredUpload) {
    return file;
  }

  @Post('logos')
  @UseInterceptors(acceptUpload(fileKind.logo, fileFolder.departmentLogos))
  logo(@UploadedFile() file: StoredUpload) {
    return file;
  }
}

describe('file kinds', () => {
  const disk = new InMemoryDisk();
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [StorageModule.forRoot({ disks: { private: disk } })],
      controllers: [UploadsController],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    await app.init();
  });

  beforeEach(() => disk.clear());

  afterAll(async () => {
    await app.close();
  });

  const upload = (path: string, body: Buffer, name: string) =>
    request(app.getHttpServer()).post(`/${path}`).attach('file', body, name);

  it('stores a document under its folder, named by a UUID and its detected type', async () => {
    const response = await upload('documents', PDF, 'id.png').expect(201);

    expect(response.body).toMatchObject({
      contentType: 'application/pdf',
      key: expect.stringMatching(/^application-documents\/[0-9a-f-]{36}\.pdf$/) as unknown,
    });
    expect(disk.keys()).toHaveLength(1);
  });

  it('checks the bytes, not the name or the declared type', async () => {
    await upload('documents', SVG, 'id.pdf').expect(415);
    await upload('documents', WEBP, 'id.webp').expect(415);
    await upload('documents', PNG, 'scan.png').expect(201);

    expect(disk.keys()).toEqual([expect.stringMatching(/\.png$/)]);
  });

  it('refuses an SVG logo, and takes png and webp', async () => {
    await upload('logos', SVG, 'logo.svg').expect(415);
    await upload('logos', PDF, 'logo.pdf').expect(415);
    await upload('logos', PNG, 'logo.png').expect(201);
    await upload('logos', WEBP, 'logo.webp').expect(201);

    expect(disk.keys().every((key) => key.startsWith('department-logos/'))).toBe(true);
  });

  it('refuses a file over the size of its kind, storing nothing', async () => {
    const big = (bytes: number, head: Buffer) => Buffer.concat([head, Buffer.alloc(bytes - head.length)]);

    await upload('logos', big(fileKind.logo.maxBytes + 1, PNG), 'logo.png').expect(413);
    await upload('documents', big(fileKind.document.maxBytes + 1, PDF), 'id.pdf').expect(413);
    await upload('documents', big(fileKind.document.maxBytes, PDF), 'id.pdf').expect(201);

    expect(disk.keys()).toHaveLength(1);
  });
});
