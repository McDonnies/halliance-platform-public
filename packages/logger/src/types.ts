import type { LevelWithSilent } from 'pino';

export type LogLevel = LevelWithSilent;
export type LogContext = Record<string, unknown>;

export type HallianceLoggerOptions = {
  app: string;
  level?: LogLevel;
  logDir?: string;
  prettyJson?: boolean;
  consoleEnabled?: boolean;
  fileEnabled?: boolean;
  filePrefix?: string;
  defaultContext?: Record<string, string | number | boolean | null>;
  rotation?: {
    frequency?: 'daily';
    maxFiles?: number;
  };
};
