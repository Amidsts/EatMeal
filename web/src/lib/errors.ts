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

  // RTK Query error shapes: FetchBaseQueryError ({status, data}) or SerializedError ({message})
  if (err && typeof err === "object") {
    if ("data" in err) {
      const data = (err as { data?: unknown }).data;
      if (data && typeof data === "object" && "message" in data && typeof (data as { message?: unknown }).message === "string") {
        return (data as { message: string }).message;
      }
    }
    if ("message" in err && typeof (err as { message?: unknown }).message === "string") {
      return (err as { message: string }).message;
    }
  }

  return "An unexpected error occurred.";
}
