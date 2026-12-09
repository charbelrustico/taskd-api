import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppException } from '../errors/app.exception';
import type { AppFieldErrors } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';
import {
  REQUEST_ID_HEADER,
  requestIdMiddleware,
} from '../middleware/request-id.middleware';
import type { RequestWithId } from '../middleware/request-id.middleware';

interface ErrorPayload {
  statusCode: number;
  code: string;
  message: string;
  fieldErrors: AppFieldErrors;
  details: Record<string, unknown>;
  retryAfterSeconds: number | null;
  requestId: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<RequestWithId>();
    const response = context.getResponse<Response>();

    if (response.headersSent) {
      return;
    }

    const requestId = resolveRequestId(request, response);
    const payload = this.toPayload(exception, requestId);

    response.setHeader(REQUEST_ID_HEADER, requestId);

    if (payload.retryAfterSeconds !== null) {
      response.setHeader('Retry-After', String(payload.retryAfterSeconds));
    }

    this.logServerError(exception, payload, request);

    response.status(payload.statusCode).json(payload);
  }

  private toPayload(exception: unknown, requestId: string): ErrorPayload {
    if (exception instanceof AppException) {
      return {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: exception.message,
        fieldErrors: exception.fieldErrors,
        details: exception.details,
        retryAfterSeconds: exception.retryAfterSeconds,
        requestId,
      };
    }

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();

      return {
        statusCode,
        code: mapStatusToCode(statusCode),
        message: extractMessage(exception),
        fieldErrors: extractFieldErrors(exception),
        details: {},
        retryAfterSeconds: null,
        requestId,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Internal server error',
      fieldErrors: {},
      details: {},
      retryAfterSeconds: null,
      requestId,
    };
  }

  private logServerError(
    exception: unknown,
    payload: ErrorPayload,
    request: RequestWithId,
  ): void {
    if (payload.statusCode < 500) {
      return;
    }

    const method = request.method;
    const route = request.originalUrl;
    const userId = request.user?.id ?? 'anonymous';
    const stack = exception instanceof Error ? exception.stack : undefined;

    this.logger.error(
      `[${payload.requestId}] ${method} ${route} user=${userId} code=${payload.code}`,
      stack,
    );
  }
}

function resolveRequestId(request: RequestWithId, response: Response): string {
  if (request.requestId) {
    return request.requestId;
  }

  // Le middleware a normalement déjà posé l'identifiant. Ce fallback couvre
  // les erreurs qui surviendraient avant son exécution.
  requestIdMiddleware(request, response, () => undefined);

  return request.requestId;
}

function mapStatusToCode(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return ErrorCode.VALIDATION_ERROR;
    case 401:
      return ErrorCode.UNAUTHENTICATED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.RESOURCE_NOT_FOUND;
    case 409:
      return ErrorCode.CONFLICT;
    case 429:
      return ErrorCode.RATE_LIMITED;
    default:
      return statusCode >= 500
        ? ErrorCode.INTERNAL_ERROR
        : ErrorCode.HTTP_ERROR;
  }
}

function extractMessage(exception: HttpException): string {
  const response = exception.getResponse();

  if (typeof response === 'string') {
    return response;
  }

  if (typeof response === 'object' && response !== null) {
    const message = (response as { message?: unknown }).message;

    if (typeof message === 'string') {
      return message;
    }

    if (Array.isArray(message)) {
      const first = message.find((item) => typeof item === 'string');
      if (typeof first === 'string') {
        return first;
      }
    }
  }

  return exception.message || 'Request failed';
}

function extractFieldErrors(exception: HttpException): AppFieldErrors {
  const response = exception.getResponse();

  if (typeof response !== 'object' || response === null) {
    return {};
  }

  const fieldErrors = (response as { fieldErrors?: unknown }).fieldErrors;

  return isFieldErrors(fieldErrors) ? fieldErrors : {};
}

function isFieldErrors(value: unknown): value is AppFieldErrors {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
