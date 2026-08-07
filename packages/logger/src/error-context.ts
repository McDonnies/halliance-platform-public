function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isAxiosLikeError(error: unknown): error is Record<string, unknown> & {
  isAxiosError: boolean;
  message?: unknown;
  code?: unknown;
  response?: { status?: unknown; data?: unknown };
} {
  return isObject(error) && error.isAxiosError === true;
}

export function getErrorContext(error: unknown): Record<string, unknown> {
  if (isAxiosLikeError(error)) {
    return {
      err: error,
      errorMessage: typeof error.message === 'string' ? error.message : 'Unknown Axios error',
      errorCode: typeof error.code === 'string' ? error.code : undefined,
      errorStatus: error.response?.status,
      errorResponse: error.response?.data,
    };
  }

  if (error instanceof Error) {
    return {
      err: error,
      errorMessage: error.message,
    };
  }

  return {
    err: error,
  };
}
