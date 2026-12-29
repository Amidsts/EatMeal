import { HttpCode } from "./types";

class BaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BaseError";

    Error.captureStackTrace(this, this.constructor);
  }

  toString() {
    return JSON.stringify({
      name: this.name,
      message: this.message,
      stack: this.stack,
    });
  }
}

/**
 * Internal server error
 * is handled internally.
 * It should not be sent to the client
 */
export class InternalError extends BaseError {
  readonly statusCode: HttpCode;
  readonly code: string;

  constructor({ message, code }: { message: string; code: string }) {
    super(message);

    this.name = "InternalError";
    this.statusCode = 500;
    this.code = code;
  }
}

/**
 * Route error
 * is handled by the router and should be sent to the client for display to the user.
 * The error message can be shown to the user without formatting.
 */
export class RouteError extends BaseError {
  readonly statusCode: HttpCode;
  readonly code: string;

  constructor(
    { message, code }: { message: string; code: string },
    httpCode?: HttpCode,
  ) {
    super(message);

    this.name = "RouteError";
    this.statusCode = httpCode || 422;
    this.code = code;
  }
}
/**
 * Integration error
 * a call to an external provider (e.g. Paystack) failed or returned an
 * unsuccessful response. The message is safe to show to the client.
 */
export class IntegrationError extends BaseError {
  readonly statusCode: HttpCode;
  readonly code = "integration_failed";

  constructor(message: string, httpCode?: HttpCode) {
    super(message);

    this.name = "IntegrationError";
    this.statusCode = httpCode || 500;
  }
}
