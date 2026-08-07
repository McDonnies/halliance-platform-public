import OpenAI from 'openai';

import type {
  GenerateTextInput,
  GenerateTextOutput,
  OpenAiLogger,
  OpenAiRequestResult,
} from './types.js';

type OpenAiReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
type OpenAiTextVerbosity = 'low' | 'medium' | 'high';

export class OpenAiClient {
  private readonly apiKey: string;
  private readonly client: OpenAI | null;
  private readonly logger: OpenAiLogger;
  private readonly defaultModel: string;
  private readonly timeoutMs: number;
  private readonly defaultReasoningEffort: OpenAiReasoningEffort;
  private readonly defaultTextVerbosity: OpenAiTextVerbosity;
  private readonly defaultMaxOutputTokens: number;
  private readonly defaultPromptCacheKey: string;

  constructor(
    apiKey = process.env.OPENAI_API_KEY ?? '',
    logger: OpenAiLogger = console,
    defaultModel = process.env.OPENAI_MODEL ?? 'gpt-5-mini',
    timeoutMs = Number(process.env.OPENAI_TIMEOUT_MS) || 100000,
  ) {
    this.apiKey = apiKey.trim();
    this.logger = logger;
    this.defaultModel = defaultModel;
    this.timeoutMs = timeoutMs;
    this.defaultReasoningEffort =
      ((process.env.OPENAI_REASONING_EFFORT?.trim().toLowerCase() as OpenAiReasoningEffort | undefined) ?? 'low');
    this.defaultTextVerbosity =
      ((process.env.OPENAI_TEXT_VERBOSITY?.trim().toLowerCase() as OpenAiTextVerbosity | undefined) ?? 'low');
    this.defaultMaxOutputTokens = this.parsePositiveInteger(process.env.OPENAI_MAX_OUTPUT_TOKENS) ?? 1200;
    this.defaultPromptCacheKey =
      process.env.OPENAI_PROMPT_CACHE_KEY?.trim() || 'hs-openai-sales-helper:deal-summary:v1';
    this.client = this.apiKey
      ? new OpenAI({
          apiKey: this.apiKey,
          timeout: this.timeoutMs,
          maxRetries: 0,
        })
      : null;
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0 && this.client !== null;
  }

  async generateText(input: GenerateTextInput): Promise<OpenAiRequestResult<GenerateTextOutput>> {
    if (!this.client) {
      return {
        ok: false,
        error: 'OPENAI_API_KEY is not configured',
      };
    }

    const model = input.model || this.defaultModel;
    const systemChars = input.systemPrompt.length;
    const userChars = input.userPrompt.length;
    const startedAt = Date.now();

    try {
      const request = this.buildResponsesRequest(model, input);

      this.logger.info(
        {
          model,
          systemChars,
          userChars,
          totalChars: systemChars + userChars,
          reasoningEffort: this.supportsReasoningControls(model) ? this.defaultReasoningEffort : null,
          textVerbosity: this.supportsTextVerbosity(model) ? this.defaultTextVerbosity : null,
          maxOutputTokens: this.defaultMaxOutputTokens,
        },
        'Starting OpenAI summary request',
      );

      const response = await this.client.responses.create(
        request,
        {
          timeout: this.timeoutMs,
          maxRetries: 0,
        },
      );
      const elapsedMs = Date.now() - startedAt;

      const text = response.output_text?.trim() || '';

      if (!text) {
        return {
          ok: false,
          error: 'OpenAI returned an empty response',
        };
      }

      let parsedJson: unknown;

      if (input.jsonSchema) {
        try {
          parsedJson = JSON.parse(text);
        } catch {
          return {
            ok: false,
            error: 'OpenAI returned invalid JSON',
          };
        }
      }

      this.logger.info(
        {
          model,
          responseId: response.id,
          status: response.status,
          elapsedMs,
          systemChars,
          userChars,
          inputTokens: response.usage?.input_tokens ?? null,
          outputTokens: response.usage?.output_tokens ?? null,
          reasoningTokens: response.usage?.output_tokens_details?.reasoning_tokens ?? null,
        },
        'OpenAI summary request completed',
      );

      return {
        ok: true,
        data: {
          model,
          text,
          parsedJson,
          usage: {
            inputTokens: response.usage?.input_tokens ?? null,
            outputTokens: response.usage?.output_tokens ?? null,
            reasoningTokens: response.usage?.output_tokens_details?.reasoning_tokens ?? null,
          },
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown OpenAI error';
      this.logger.error(
        {
          model,
          systemChars,
          userChars,
          elapsedMs: Date.now() - startedAt,
          message,
        },
        'OpenAI request failed',
      );

      return {
        ok: false,
        error: message,
      };
    }
  }

  private buildResponsesRequest(model: string, input: GenerateTextInput) {
    const textConfig = input.jsonSchema
      ? {
          ...(this.supportsTextVerbosity(model)
            ? {
                verbosity: this.defaultTextVerbosity,
              }
            : {}),
          format: {
            type: 'json_schema' as const,
            name: input.jsonSchema.name,
            strict: input.jsonSchema.strict ?? true,
            schema: input.jsonSchema.schema,
          },
        }
      : this.supportsTextVerbosity(model)
        ? {
            verbosity: this.defaultTextVerbosity,
          }
        : undefined;

    const request = {
      model,
      instructions: input.systemPrompt,
      input: input.userPrompt,
      max_output_tokens: this.defaultMaxOutputTokens,
      prompt_cache_key: this.defaultPromptCacheKey,
      ...(textConfig ? { text: textConfig } : {}),
    };

    if (this.supportsReasoningControls(model)) {
      return {
        ...request,
        reasoning: {
          effort: this.defaultReasoningEffort,
        },
      };
    }

    return request;
  }

  private supportsReasoningControls(model: string): boolean {
    const normalized = model.trim().toLowerCase();

    return normalized.startsWith('gpt-5') || /^o\d/.test(normalized);
  }

  private supportsTextVerbosity(model: string): boolean {
    return model.trim().toLowerCase().startsWith('gpt-5');
  }

  private parsePositiveInteger(value: string | undefined): number | null {
    if (!value) {
      return null;
    }

    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }
}
