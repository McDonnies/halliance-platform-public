import type { PrismaClient } from '@prisma/client';

export type Log = Awaited<ReturnType<PrismaClient['log']['create']>>;
export type DealSummary = NonNullable<Awaited<ReturnType<PrismaClient['dealSummary']['findUnique']>>>;
export type InteractionSummary = Awaited<ReturnType<PrismaClient['interactionSummary']['create']>>;
export type InteractionCollectionStatus = Awaited<
  ReturnType<PrismaClient['interactionCollectionStatus']['create']>
>;
