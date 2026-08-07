import { PrismaClient } from '@prisma/client';
import {
  Decimal,
  objectEnumValues,
  type InputJsonValue,
  type PrismaClientOptions as RuntimePrismaClientOptions,
} from '@prisma/client/runtime/library.js';

import type { DatabaseConfig } from './config.js';

export type CreatePrismaClientOptions = {
  datasourceUrl?: string;
  config?: DatabaseConfig | null;
  log?: RuntimePrismaClientOptions['log'];
  errorFormat?: RuntimePrismaClientOptions['errorFormat'];
};

export type PrismaClientLogOptions = RuntimePrismaClientOptions['log'];
export type PrismaJsonValueInput = InputJsonValue;
export const prismaDbNull: unknown = objectEnumValues.instances.DbNull;
export const PrismaDecimal = Decimal;

export function createPrismaClient(options: CreatePrismaClientOptions = {}): PrismaClient {
  const datasourceUrl = options.datasourceUrl ?? options.config?.datasourceUrl;

  return new PrismaClient({
    datasourceUrl,
    log: options.log,
    errorFormat: options.errorFormat,
  });
}

export async function connectPrisma(client: PrismaClient): Promise<void> {
  await client.$connect();
}

export async function disconnectPrisma(client: PrismaClient): Promise<void> {
  await client.$disconnect();
}

export { PrismaClient };
