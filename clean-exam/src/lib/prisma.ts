import { PrismaClient } from '@prisma/client';
import { after } from 'next/server';

const WRITE_OPERATIONS = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
]);

function toScalarFields(obj: unknown): Record<string, unknown> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (v === null || v instanceof Date || typeof v !== 'object') {
      out[k] = v;
    }
  }
  return out;
}

function getBackupDelegate(backupClient: PrismaClient, model: string): any {
  const key = model.charAt(0).toLowerCase() + model.slice(1);
  return (backupClient as Record<string, any>)[key];
}

function scheduleBackupTask(task: () => Promise<void>) {
  const safeRun = async () => {
    try {
      await task();
    } catch (err) {
      console.warn(
        '[BackupSync] Gagal sinkronisasi realtime ke database cadangan:',
        err instanceof Error ? err.message : err
      );
    }
  };

  try {
    after(safeRun);
  } catch {
    // Di luar cakupan request Next.js (mis. script CLI): jalankan secara aman tanpa memblokir
    void safeRun();
  }
}

const createBaseClient = (url: string | undefined) => {
  return new PrismaClient({
    datasources: {
      db: { url },
    },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
};

declare global {
  var prismaBaseGlobal: undefined | ReturnType<typeof createBaseClient>;
  var prismaBackupGlobal: undefined | ReturnType<typeof createBaseClient>;
  var prismaExtendedGlobal: undefined | ReturnType<typeof createExtendedPrisma>;
}

const getBackupClient = (): PrismaClient | null => {
  const primaryUrl = process.env.DATABASE_URL;
  const backupUrl = process.env.BACKUP_DATABASE_URL;

  if (!backupUrl || backupUrl === primaryUrl) {
    return null;
  }

  if (!globalThis.prismaBackupGlobal) {
    globalThis.prismaBackupGlobal = createBaseClient(backupUrl);
  }
  return globalThis.prismaBackupGlobal;
};

const createExtendedPrisma = () => {
  const base = globalThis.prismaBaseGlobal ?? createBaseClient(process.env.DATABASE_URL);
  globalThis.prismaBaseGlobal = base;

  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }: any) {
          const backupUrl = process.env.BACKUP_DATABASE_URL;
          const shouldMirror =
            Boolean(model) &&
            WRITE_OPERATIONS.has(operation) &&
            Boolean(backupUrl) &&
            backupUrl !== process.env.DATABASE_URL;

          if (!shouldMirror) {
            return query(args);
          }

          // Pastikan UUID konsisten antara DB utama dan DB backup sebelum eksekusi
          let preparedArgs = args;
          if (operation === 'create' && args?.data && typeof args.data === 'object' && !Array.isArray(args.data)) {
            if (!args.data.id) {
              preparedArgs = {
                ...args,
                data: {
                  ...args.data,
                  id: globalThis.crypto.randomUUID(),
                },
              };
            }
          } else if (
            (operation === 'createMany' || operation === 'createManyAndReturn') &&
            Array.isArray(args?.data)
          ) {
            preparedArgs = {
              ...args,
              data: args.data.map((row: Record<string, unknown>) => ({
                ...row,
                id: row.id || globalThis.crypto.randomUUID(),
              })),
            };
          } else if (operation === 'upsert' && args?.create && typeof args.create === 'object') {
            if (!args.create.id) {
              preparedArgs = {
                ...args,
                create: {
                  ...args.create,
                  id: globalThis.crypto.randomUUID(),
                },
              };
            }
          }

          const result = await query(preparedArgs);

          const backupClient = getBackupClient();
          if (backupClient && model) {
            const delegate = getBackupDelegate(backupClient, model);
            if (delegate) {
              scheduleBackupTask(async () => {
                if (operation === 'create') {
                  const row = {
                    ...toScalarFields(preparedArgs?.data),
                    ...toScalarFields(result),
                  };
                  if (typeof row.id === 'string') {
                    await delegate.upsert({
                      where: { id: row.id },
                      create: row,
                      update: row,
                    });
                  }
                } else if (operation === 'createMany' || operation === 'createManyAndReturn') {
                  if (Array.isArray(preparedArgs?.data) && preparedArgs.data.length > 0) {
                    await delegate.createMany({
                      data: preparedArgs.data.map(toScalarFields),
                      skipDuplicates: true,
                    });
                  }
                } else if (operation === 'update' || operation === 'upsert') {
                  const row = toScalarFields(result);
                  if (typeof row.id === 'string' && !preparedArgs?.select) {
                    await delegate.upsert({
                      where: { id: row.id },
                      create: row,
                      update: row,
                    });
                  } else if (operation === 'update') {
                    await delegate.updateMany({
                      where: preparedArgs?.where,
                      data: preparedArgs?.data,
                    });
                  } else {
                    await delegate.upsert(preparedArgs);
                  }
                } else if (operation === 'updateMany') {
                  await delegate.updateMany({
                    where: preparedArgs?.where,
                    data: preparedArgs?.data,
                  });
                } else if (operation === 'delete') {
                  const deletedId = (result as any)?.id;
                  await delegate.deleteMany({
                    where: typeof deletedId === 'string' ? { id: deletedId } : preparedArgs?.where,
                  });
                } else if (operation === 'deleteMany') {
                  await delegate.deleteMany({
                    where: preparedArgs?.where,
                  });
                }
              });
            }
          }

          return result;
        },
      },
    },
  });
};

const prisma = globalThis.prismaExtendedGlobal ?? createExtendedPrisma();

export default prisma;

// Cache instance Prisma di globalThis agar serverless isolates memakai ulang koneksi secara efisien
globalThis.prismaExtendedGlobal = prisma;
