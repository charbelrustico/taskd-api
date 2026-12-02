import { Injectable } from '@nestjs/common';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { ProfilesService } from '../../identity/profiles/profiles.service';
import type { PublicUser } from '../../identity/auth/types/registration';
import {
  ApplicationDeadlineError,
  ApplicationTaskClosedError,
  ApplicationsRepository,
  SelfApplicationError,
  TaskFullError,
} from './applications.repository';
import type {
  ApplicationRecord,
  CandidateRecord,
} from './applications.repository';
import { OfferRepository } from '../offer.repository';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly offers: OfferRepository,
    private readonly profiles: ProfilesService,
  ) {}

  async apply(
    user: PublicUser,
    taskId: string,
    motivationMessage?: string | null,
  ): Promise<ApplicationRecord> {
    if (!(await this.profiles.isProfileComplete(user.id))) {
      throw new AppException({
        statusCode: 409,
        code: ErrorCode.PROFILE_INCOMPLETE,
        message: 'A complete collaborator profile is required',
      });
    }

    try {
      const result = await this.repository.createApplication(
        taskId,
        user.id,
        motivationMessage?.trim() || null,
      );
      if (!result) throw notFound('Task not found');
      if (result.kind === 'quiz-required') {
        throw new AppException({
          statusCode: 409,
          code: ErrorCode.QUIZ_REQUIRED,
          message: 'Submit the task quiz before applying',
          details: {
            quizId: result.quizId,
            questionCount: result.questionCount,
          },
        });
      }
      return result.application!;
    } catch (error) {
      throw mapApplicationError(error);
    }
  }

  listMyApplications(user: PublicUser): Promise<ApplicationRecord[]> {
    return this.repository.listMyApplications(user.id);
  }

  async withdraw(user: PublicUser, taskId: string): Promise<void> {
    if (await this.repository.withdraw(taskId, user.id)) return;
    const application = await this.repository.getApplication(taskId, user.id);
    if (!application) throw notFound('Application not found');
    throw invalidStatus('Only sent applications can be withdrawn');
  }

  async listCandidates(
    user: PublicUser,
    taskId: string,
    includeRejected: boolean,
  ): Promise<CandidateRecord[]> {
    const candidates = await this.repository.listCandidates(
      taskId,
      user.id,
      includeRejected,
    );
    if (!candidates) await this.assertOwnedTask(user.id, taskId);
    return candidates!;
  }

  async accept(
    user: PublicUser,
    taskId: string,
    collaboratorId: string,
    agreedAmount: number,
  ): Promise<{ status: 'selected' }> {
    if (!Number.isSafeInteger(agreedAmount) || agreedAmount <= 0) {
      throw new AppException({
        statusCode: 400,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Request validation failed',
        fieldErrors: { agreedAmount: { code: 'MIN', params: { min: 1 } } },
      });
    }
    const result = await this.repository.accept(
      taskId,
      collaboratorId,
      user.id,
      agreedAmount,
    );
    if (result === 'accepted') return { status: 'selected' };
    if (result === 'not-found') {
      await this.assertOwnedTask(user.id, taskId);
      throw notFound('Application not found');
    }
    if (result === 'full') {
      throw new AppException({
        statusCode: 409,
        code: ErrorCode.TASK_FULL,
        message: 'Task has no remaining places',
      });
    }
    throw invalidStatus('Application cannot be accepted in its current state');
  }

  async reject(
    user: PublicUser,
    taskId: string,
    collaboratorId: string,
    reason?: string | null,
  ): Promise<{ status: 'rejected' }> {
    const result = await this.repository.reject(
      taskId,
      collaboratorId,
      user.id,
      reason?.trim() || null,
    );
    if (result === 'rejected') return { status: 'rejected' };
    if (result === 'not-found') {
      await this.assertOwnedTask(user.id, taskId);
      throw notFound('Application not found');
    }
    throw invalidStatus('Only sent applications can be rejected');
  }

  async respond(
    user: PublicUser,
    taskId: string,
    response: 'accept' | 'decline',
  ): Promise<{ status: 'accepted' | 'declined' }> {
    const result = await this.repository.respond(taskId, user.id, response);
    if (result === 'accepted' || result === 'declined') {
      return { status: result };
    }
    if (result === 'expired') {
      throw invalidStatus('The selection response deadline has passed');
    }
    if (result === 'not-found') {
      throw notFound('Application not found');
    }
    throw invalidStatus('Application cannot be answered in its current state');
  }

  async getCandidate(
    user: PublicUser,
    taskId: string,
    collaboratorId: string,
  ): Promise<CandidateRecord> {
    const candidates = await this.listCandidates(user, taskId, true);
    const candidate = candidates.find(
      (item) => item.collaboratorId === collaboratorId,
    );
    if (!candidate) throw notFound('Application not found');
    return candidate;
  }

  private async assertOwnedTask(userId: string, taskId: string): Promise<void> {
    const task = await this.offers.getTaskOwner(taskId);
    if (!task) throw notFound('Task not found');
    if (task.delegatorId !== userId) {
      throw new AppException({
        statusCode: 403,
        code: ErrorCode.NOT_OWNER,
        message: 'Task is owned by another user',
      });
    }
  }
}

function mapApplicationError(error: unknown): Error {
  if (error instanceof AppException) return error;
  if (error instanceof SelfApplicationError) {
    return new AppException({
      statusCode: 403,
      code: ErrorCode.SELF_APPLICATION,
      message: 'Users cannot apply to their own tasks',
    });
  }
  if (error instanceof TaskFullError) {
    return new AppException({
      statusCode: 409,
      code: ErrorCode.TASK_FULL,
      message: 'Task has no remaining places',
    });
  }
  if (error instanceof ApplicationDeadlineError) {
    return new AppException({
      statusCode: 409,
      code: ErrorCode.DEADLINE_PASSED,
      message: 'Task application deadline has passed',
    });
  }
  if (error instanceof ApplicationTaskClosedError) {
    return new AppException({
      statusCode: 409,
      code: ErrorCode.TASK_NOT_PUBLISHED,
      message: 'Task is not open for applications',
    });
  }
  if (isUniqueViolation(error)) {
    return new AppException({
      statusCode: 409,
      code: ErrorCode.APPLICATION_ALREADY_EXISTS,
      message: 'An application already exists for this task',
    });
  }
  return error instanceof Error
    ? error
    : new Error('Unexpected application failure');
}

function notFound(message: string): AppException {
  return new AppException({
    statusCode: 404,
    code: ErrorCode.RESOURCE_NOT_FOUND,
    message,
  });
}

function invalidStatus(message: string): AppException {
  return new AppException({
    statusCode: 409,
    code: ErrorCode.INVALID_STATUS,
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
