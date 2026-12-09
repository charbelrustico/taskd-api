import { HttpException } from '@nestjs/common';

export interface AppFieldError {
  code: string;
  params?: Record<string, string | number | boolean>;
}

export type AppFieldErrors = Record<string, AppFieldError>;

export interface AppExceptionOptions {
  statusCode: number;
  code: string;
  message: string;
  fieldErrors?: AppFieldErrors;
  details?: Record<string, unknown>;
  retryAfterSeconds?: number | null;
}

export class AppException extends HttpException {
  readonly code: string;
  readonly fieldErrors: AppFieldErrors;
  readonly details: Record<string, unknown>;
  readonly retryAfterSeconds: number | null;

  constructor(options: AppExceptionOptions) {
    super(
      {
        code: options.code,
        message: options.message,
        fieldErrors: options.fieldErrors ?? {},
        details: options.details ?? {},
        retryAfterSeconds: options.retryAfterSeconds ?? null,
      },
      options.statusCode,
    );

    this.name = 'AppException';
    this.message = options.message;
    this.code = options.code;
    this.fieldErrors = options.fieldErrors ?? {};
    this.details = options.details ?? {};
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}
