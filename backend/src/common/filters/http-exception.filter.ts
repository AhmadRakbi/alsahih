import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const isHttpException = exception instanceof HttpException;
    const isProduction = process.env.NODE_ENV === 'production';

    const status =
      isHttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      isHttpException ? exception.getResponse() : null;

    if (!isHttpException) {
      const errorMessage = exception instanceof Error ? exception.message : String(exception);
      const errorStack = exception instanceof Error ? exception.stack : undefined;
      console.error(`[http-exception] ${request.method} ${request.url} failed: ${errorMessage}`);
      if (errorStack) {
        console.error(errorStack);
      }
    }

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      error:
        typeof exceptionResponse === 'object' && exceptionResponse
          ? exceptionResponse
          : {
              message:
                !isProduction && exception instanceof Error && exception.message.trim()
                  ? exception.message
                  : 'Internal server error',
            },
    });
  }
}
