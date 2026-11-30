import { Module } from '@nestjs/common';
import { FilesController } from './files.controller.js';
import { StoredFiles } from './stored-files.service.js';

@Module({
  controllers: [FilesController],
  providers: [StoredFiles],
  exports: [StoredFiles],
})
export class FilesModule {}
