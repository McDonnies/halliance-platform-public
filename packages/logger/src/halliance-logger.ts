import path from 'node:path';
import { createRequire } from 'node:module';
import { Writable } from 'node:stream';
import pino, {
  type Logger as PinoLogger,
  type LoggerOptions as PinoLoggerOptions,
  type StreamEntry,
} from 'pino';

import { getErrorContext } from './error-context.js';
import type { HallianceLoggerOptions, LogContext, LogLevel } from './types.js';

type InternalState = {
  logger: PinoLogger;
  defaultContext: LogContext;
};

type WritableDestination = {
  write: (...args: any[]) => boolean;
  once?: (...args: any[]) => void;
  flush?: (callback?: (error?: Error | null) => void) => void;
};

type LogMethod = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';

type NormalizedLogInput = {
  message: string;
  context: LogContext;
};

const DEFAULT_LEVEL: LogLevel = 'info';
const DEFAULT_ROTATION_FREQUENCY = 'daily';
const DEFAULT_MAX_FILES = 14;
const require = createRequire(import.meta.url);
const PINO_ROLL_TARGET = require.resolve('pino-roll');

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function stripUndefinedValues(context: LogContext): LogContext {
  return Object.fromEntries(Object.entries(context).filter(([, value]) => value !== undefined));
}

class PrettyJsonWritable extends Writable {
  readonly #destination: WritableDestination;
  #buffer = '';

  constructor(destination: WritableDestination) {
    super();
    this.#destination = destination;
  }

  override _write(chunk: Buffer | string, _encoding: BufferEncoding, callback: (error?: Error | null) => void): void {
    this.#buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8');

    this.flushCompleteLines()
      .then(() => callback())
      .catch((error) => callback(error instanceof Error ? error : new Error(String(error))));
  }

  override _final(callback: (error?: Error | null) => void): void {
    this.flushRemainder()
      .then(() => callback())
      .catch((error) => callback(error instanceof Error ? error : new Error(String(error))));
  }

  private async flushCompleteLines(): Promise<void> {
    const lines = this.#buffer.split('\n');
    this.#buffer = lines.pop() ?? '';

    for (const line of lines) {
      if (!line.trim()) {
        continue;
      }

      await this.writeToDestination(this.formatLine(line));
    }
  }

  private async flushRemainder(): Promise<void> {
    if (!this.#buffer.trim()) {
      return;
    }

    await this.writeToDestination(this.formatLine(this.#buffer));
    this.#buffer = '';
  }

  private formatLine(line: string): string {
    try {
      return `${JSON.stringify(JSON.parse(line), null, 2)}\n`;
    } catch {
      return `${line}\n`;
    }
  }

  private async writeToDestination(content: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = (error?: Error | null) => {
        if (settled) {
          return;
        }

        settled = true;

        if (error) {
          reject(error);
          return;
        }

        resolve();
      };

      const canContinue = this.#destination.write(content, done);

      if (!canContinue && 'once' in this.#destination && typeof this.#destination.once === 'function') {
        this.#destination.once('drain', () => done());
        return;
      }

      if ('flush' in this.#destination && typeof this.#destination.flush === 'function') {
        this.#destination.flush((error?: Error | null) => done(error));
        return;
      }

      done();
    });
  }
}

function maybeWrapPrettyJsonStream(
  stream: WritableDestination,
  prettyJson: boolean,
): WritableDestination {
  return prettyJson ? new PrettyJsonWritable(stream) : stream;
}

function resolveLogDestination(options: HallianceLoggerOptions): string {
  const logDir = options.logDir ?? path.resolve(process.cwd(), 'logs');
  const filePrefix = options.filePrefix ?? options.app;

  return path.join(logDir, `${filePrefix}.log`);
}

function createStream(options: HallianceLoggerOptions) {
  const streams: StreamEntry[] = [];
  const level = options.level ?? DEFAULT_LEVEL;
  const consoleEnabled = options.consoleEnabled ?? true;
  const fileEnabled = options.fileEnabled ?? true;
  const prettyJson = options.prettyJson ?? false;

  if (consoleEnabled) {
    streams.push({
      stream: maybeWrapPrettyJsonStream(process.stdout, prettyJson),
    });
  }

  if (fileEnabled) {
    const maxFiles = Math.max(2, options.rotation?.maxFiles ?? DEFAULT_MAX_FILES);
    const limitCount = maxFiles - 1;

    streams.push({
      stream: maybeWrapPrettyJsonStream(
        pino.transport({
          target: PINO_ROLL_TARGET,
          options: {
            file: resolveLogDestination(options),
            frequency: options.rotation?.frequency ?? DEFAULT_ROTATION_FREQUENCY,
            dateFormat: 'yyyy-MM-dd',
            mkdir: true,
            limit: {
              count: limitCount,
              removeOtherLogFiles: true,
            },
          },
        }),
        prettyJson,
      ),
    });
  }

  if (streams.length === 0) {
    return undefined;
  }

  return pino.multistream(streams);
}

function createPinoLogger(options: HallianceLoggerOptions): PinoLogger {
  const loggerOptions: PinoLoggerOptions = {
    base: undefined,
    level: options.level ?? DEFAULT_LEVEL,
    messageKey: 'message',
    timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
    formatters: {
      bindings: () => ({}),
      level: (label) => ({ level: label }),
    },
  };

  const stream = createStream(options);
  return stream ? pino(loggerOptions, stream) : pino(loggerOptions);
}

function normalizeLogInput(firstArg?: unknown, secondArg?: unknown): NormalizedLogInput {
  if (typeof firstArg === 'string') {
    return {
      message: firstArg,
      context: {},
    };
  }

  if (firstArg instanceof Error) {
    return {
      message: typeof secondArg === 'string' ? secondArg : firstArg.message,
      context: getErrorContext(firstArg),
    };
  }

  if (isObject(firstArg)) {
    return {
      message: typeof secondArg === 'string' ? secondArg : '',
      context: { ...firstArg },
    };
  }

  return {
    message: typeof secondArg === 'string' ? secondArg : '',
    context: {},
  };
}

export class HallianceLogger {
  readonly #options: HallianceLoggerOptions;
  readonly #logger: PinoLogger;
  readonly #defaultContext: LogContext;

  constructor(options: HallianceLoggerOptions, internalState?: InternalState) {
    this.#options = {
      ...options,
      level: options.level ?? DEFAULT_LEVEL,
      consoleEnabled: options.consoleEnabled ?? true,
      fileEnabled: options.fileEnabled ?? true,
      filePrefix: options.filePrefix ?? options.app,
      rotation: {
        frequency: options.rotation?.frequency ?? DEFAULT_ROTATION_FREQUENCY,
        maxFiles: options.rotation?.maxFiles ?? DEFAULT_MAX_FILES,
      },
      defaultContext: options.defaultContext ?? {},
    };
    this.#logger = internalState?.logger ?? createPinoLogger(this.#options);
    this.#defaultContext = internalState?.defaultContext ?? { ...(this.#options.defaultContext ?? {}) };
  }

  trace(message: string): void;
  trace(context: LogContext, message?: string): void;
  trace(firstArg: unknown, secondArg?: unknown): void {
    this.log('trace', firstArg, secondArg);
  }

  debug(message: string): void;
  debug(context: LogContext, message?: string): void;
  debug(firstArg: unknown, secondArg?: unknown): void {
    this.log('debug', firstArg, secondArg);
  }

  info(message: string): void;
  info(context: LogContext, message?: string): void;
  info(firstArg: unknown, secondArg?: unknown): void {
    this.log('info', firstArg, secondArg);
  }

  warn(message: string): void;
  warn(context: LogContext, message?: string): void;
  warn(firstArg: unknown, secondArg?: unknown): void {
    this.log('warn', firstArg, secondArg);
  }

  error(message: string): void;
  error(context: LogContext, message?: string): void;
  error(firstArg: unknown, secondArg?: unknown): void {
    this.log('error', firstArg, secondArg);
  }

  fatal(message: string): void;
  fatal(context: LogContext, message?: string): void;
  fatal(firstArg: unknown, secondArg?: unknown): void {
    this.log('fatal', firstArg, secondArg);
  }

  child(context: LogContext): HallianceLogger {
    const mergedContext = stripUndefinedValues({
      ...this.#defaultContext,
      ...context,
    });

    return new HallianceLogger(this.#options, {
      logger: this.#logger,
      defaultContext: mergedContext,
    });
  }

  raw(): PinoLogger {
    return this.#logger;
  }

  private log(method: LogMethod, firstArg: unknown, secondArg?: unknown): void {
    const normalized = normalizeLogInput(firstArg, secondArg);
    const mergedContext = stripUndefinedValues({
      ...this.#defaultContext,
      ...normalized.context,
    });

    const rawEvent = mergedContext.event;
    const event = typeof rawEvent === 'string' ? rawEvent : null;
    if ('event' in mergedContext) {
      delete mergedContext.event;
    }

    this.#logger[method](
      {
        app: this.#options.app,
        ...(event ? { event } : {}),
        context: mergedContext,
      },
      normalized.message,
    );
  }
}
