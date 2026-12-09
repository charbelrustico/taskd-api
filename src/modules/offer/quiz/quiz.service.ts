import { Injectable } from '@nestjs/common';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import type { PublicUser } from '../../identity/auth/types/registration';
import type { SaveQuizDto } from './quiz.dto';
import {
  QuizAlreadySubmittedError,
  QuizLockedError,
  QuizNotFoundError,
  QuizOptionError,
  QuizOrderError,
  QuizRepository,
  QuizTaskClosedError,
  RetestUnavailableError,
} from './quiz.repository';
import type { QuizAttemptRecord, QuizRecord } from './quiz.repository';

@Injectable()
export class QuizService {
  constructor(private readonly repository: QuizRepository) {}

  async saveQuiz(
    user: PublicUser,
    taskId: string,
    dto: SaveQuizDto,
  ): Promise<QuizRecord> {
    validateQuiz(dto);
    try {
      const quiz = await this.repository.saveQuiz(taskId, user.id, dto);
      if (!quiz) throw notFound('Task not found');
      return quiz;
    } catch (error) {
      if (error instanceof QuizLockedError) {
        throw new AppException({
          statusCode: 409,
          code: ErrorCode.QUIZ_LOCKED,
          message: 'Quiz cannot be changed after an attempt has started',
        });
      }
      if (isUniqueViolation(error)) {
        throw conflict('A quiz already exists for this task');
      }
      throw error;
    }
  }

  async getQuiz(user: PublicUser, taskId: string): Promise<QuizRecord> {
    const quiz = await this.repository.getQuiz(
      taskId,
      user.id,
      user.role === 'collaborator' || user.role === 'both',
    );
    if (!quiz) throw notFound('Quiz not found');
    return quiz;
  }

  async startAttempt(
    user: PublicUser,
    taskId: string,
  ): Promise<QuizAttemptRecord> {
    try {
      const attemptId = await this.repository.startOrResumeAttempt(
        taskId,
        user.id,
      );
      const attempt = await this.repository.getAttempt(attemptId, user.id);
      if (!attempt) throw notFound('Quiz attempt not found');
      return this.finalizeIfExpired(attempt, user.id);
    } catch (error) {
      throw mapQuizError(error);
    }
  }

  async getAttempt(
    user: PublicUser,
    attemptId: string,
  ): Promise<QuizAttemptRecord> {
    try {
      const attempt = await this.repository.getAttempt(attemptId, user.id);
      if (!attempt) throw new QuizNotFoundError();
      return this.finalizeIfExpired(attempt, user.id);
    } catch (error) {
      throw mapQuizError(error);
    }
  }

  async answer(
    user: PublicUser,
    attemptId: string,
    questionId: string,
    optionId: string,
  ): Promise<{ saved: true }> {
    try {
      const result = await this.repository.answerQuestion(
        attemptId,
        user.id,
        questionId,
        optionId,
      );
      if (result === 'expired') {
        const submission = await this.repository.submitAttempt(
          attemptId,
          user.id,
        );
        throw new AppException({
          statusCode: 409,
          code: ErrorCode.INVALID_STATUS,
          message: 'Quiz time has expired',
          details: {
            submitted: true,
            score: submission.score,
            totalQuestions: submission.totalQuestions,
          },
        });
      }
      return { saved: true };
    } catch (error) {
      throw mapQuizError(error);
    }
  }

  async submit(
    user: PublicUser,
    attemptId: string,
  ): Promise<{
    id: string;
    submittedAt: Date;
    score: number;
    totalQuestions: number;
  }> {
    try {
      return await this.repository.submitAttempt(attemptId, user.id);
    } catch (error) {
      throw mapQuizError(error);
    }
  }

  async createRetest(
    user: PublicUser,
    taskId: string,
    collaboratorId: string,
  ): Promise<QuizAttemptRecord> {
    try {
      const attemptId = await this.repository.createRetest(
        taskId,
        user.id,
        collaboratorId,
      );
      const attempt = await this.repository.getAttempt(
        attemptId,
        collaboratorId,
      );
      if (!attempt) throw new QuizNotFoundError();
      return this.finalizeIfExpired(attempt, collaboratorId);
    } catch (error) {
      throw mapQuizError(error);
    }
  }

  private async finalizeIfExpired(
    attempt: QuizAttemptRecord,
    collaboratorId: string,
  ): Promise<QuizAttemptRecord> {
    if (!attempt.submittedAt && attempt.expiresAt.getTime() <= Date.now()) {
      await this.repository.submitAttempt(attempt.id, collaboratorId);
      const submitted = await this.repository.getAttempt(
        attempt.id,
        collaboratorId,
      );
      if (!submitted) throw notFound('Quiz attempt not found');
      return submitted;
    }
    return attempt;
  }
}

function validateQuiz(dto: SaveQuizDto): void {
  if (dto.questions.length < 1 || dto.questions.length > 30) {
    throw validationError('questions', 'INVALID_LENGTH');
  }
  for (const [questionIndex, question] of dto.questions.entries()) {
    const key = `questions.${questionIndex}.options`;
    const normalized = question.options.map((option) =>
      option.title.trim().toLocaleLowerCase(),
    );
    if (new Set(normalized).size !== normalized.length) {
      throw validationError(key, 'INVALID_VALUE');
    }
    if (question.options.filter((option) => option.isCorrect).length !== 1) {
      throw validationError(key, 'INVALID_VALUE');
    }
  }
}

function mapQuizError(error: unknown): Error {
  if (error instanceof AppException) return error;
  if (error instanceof QuizNotFoundError)
    return notFound('Quiz or attempt not found');
  if (error instanceof QuizAlreadySubmittedError) {
    return new AppException({
      statusCode: 409,
      code: ErrorCode.QUIZ_ALREADY_SUBMITTED,
      message: 'Quiz attempt has already been submitted',
    });
  }
  if (error instanceof QuizTaskClosedError) {
    return new AppException({
      statusCode: 409,
      code: ErrorCode.TASK_NOT_PUBLISHED,
      message: 'Task is not open for quiz attempts',
    });
  }
  if (error instanceof QuizOrderError) {
    return new AppException({
      statusCode: 409,
      code: ErrorCode.INVALID_STATUS,
      message: 'Questions must be answered in order',
    });
  }
  if (error instanceof QuizOptionError) {
    return validationError('optionId', 'INVALID_VALUE');
  }
  if (error instanceof RetestUnavailableError) {
    return new AppException({
      statusCode: 409,
      code: ErrorCode.INVALID_STATUS,
      message: 'A retest is not available',
    });
  }
  return error instanceof Error ? error : new Error('Unexpected quiz failure');
}

function validationError(field: string, code: string): AppException {
  return new AppException({
    statusCode: 400,
    code: ErrorCode.VALIDATION_ERROR,
    message: 'Request validation failed',
    fieldErrors: { [field]: { code } },
  });
}

function notFound(message: string): AppException {
  return new AppException({
    statusCode: 404,
    code: ErrorCode.RESOURCE_NOT_FOUND,
    message,
  });
}

function conflict(message: string): AppException {
  return new AppException({
    statusCode: 409,
    code: ErrorCode.CONFLICT,
    message,
  });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}
