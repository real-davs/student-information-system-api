import { ConfigService } from "@nestjs/config";
import { LocalDisk, type StorageModuleOptions } from "@nestjs/storage";

export function createStorageOptions(
  config: ConfigService,
): StorageModuleOptions {
  const appUrl = config.getOrThrow<string>("app.url");
  const root = config.getOrThrow<string>("storage.root");
  return {
    default: "private",
    disks: {
      private: new LocalDisk({
        root: `${root}/private`,
        signedUrls: {
          baseUrl: `${appUrl}/files`,
          keys: [config.getOrThrow<string>("storage.signingKey")],
        },
      }),
    },
  };
}
