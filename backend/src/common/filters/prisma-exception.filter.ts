import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let mappedError: Error = exception;
    if (exception.code === 'P2002') {
      mappedError = new ConflictException('A record with the same unique value already exists.');
    }
    if (exception.code === 'P2025') {
      mappedError = new NotFoundException('Requested record was not found.');
    }

    const status =
      'getStatus' in mappedError && typeof mappedError.getStatus === 'function'
        ? mappedError.getStatus()
        : 500;

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      error:
        'getResponse' in mappedError && typeof mappedError.getResponse === 'function'
          ? mappedError.getResponse()
          : { message: exception.message },
    });
  }
}
