export type OpenAiLogger = Pick<Console, 'error' | 'warn' | 'info'>;

export type OpenAiRequestSuccess<T> = {
  ok: true;
  data: T;
};

export type OpenAiRequestFailure = {
  ok: false;
  error: string;
};

export type OpenAiRequestResult<T> = OpenAiRequestSuccess<T> | OpenAiRequestFailure;

export type GenerateTextInput = {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  jsonSchema?: {
    name: string;
    schema: Record<string, unknown>;
    strict?: boolean;
  };
};

export type GenerateTextOutput = {
  model: string;
  text: string;
  parsedJson?: unknown;
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    reasoningTokens: number | null;
  };
};
