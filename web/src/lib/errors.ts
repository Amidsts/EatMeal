export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export class NetworkError extends Error {
  constructor() {
    super("Network unavailable. Please check your connection.");
    this.name = "NetworkError";
  }
}

export function parseError(err: unknown): string {
  if (
    err instanceof ApiError ||
    err instanceof NetworkError ||
    err instanceof Error
  ) {
    return err.message;
  }

  return "An unexpected error occurred.";
}
