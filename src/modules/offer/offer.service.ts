import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import type { PublicUser } from '../identity/auth/types/registration';
import {
  BudgetRangeError,
  MissingTaskSkillError,
  OfferRepository,
  TaskLimitError,
  TaskNameConflictError,
  TaskStateError,
} from './offer.repository';
import type {
  CreateOfferDto,
  CreateTaskDto,
  UpdateOfferDto,
  UpdateTaskDto,
} from './offer.dto';
import type {
  OfferRecord,
  OpenTaskRecord,
  TaskRecord,
} from './offer.repository';

@Injectable()
export class OfferService {
  constructor(private readonly repository: OfferRepository) {}

  async createOffer(
    user: PublicUser,
    dto: CreateOfferDto,
  ): Promise<OfferRecord> {
    validateBudget(dto.minBudget, dto.maxBudget);
    return this.repository.createOffer(user.id, dto);
  }

  listMyOffers(user: PublicUser, page: number, limit: number, search?: string) {
    return this.repository.listMyOffers(user.id, page, limit, search);
  }

  async getOffer(user: PublicUser, offerId: string): Promise<OfferRecord> {
    const offer = await this.repository.getOffer(
      offerId,
      user.id,
      user.role === 'collaborator' || user.role === 'both',
    );
    if (!offer) throw notFound('Offer not found');
    return offer;
  }

  async updateOffer(
    user: PublicUser,
    offerId: string,
    dto: UpdateOfferDto,
  ): Promise<OfferRecord> {
    if (
      dto.minBudget !== undefined &&
      dto.maxBudget !== undefined &&
      dto.minBudget >= dto.maxBudget
    ) {
      throw validationError('minBudget', 'MIN', { min: 1 });
    }

    try {
      const updated = await this.repository.updateOffer(offerId, user.id, dto);
      if (!updated) await this.assertOwnedOffer(user.id, offerId);
      return updated!;
    } catch (error) {
      if (error instanceof BudgetRangeError) {
        throw validationError('maxBudget', 'INVALID_VALUE');
      }
      throw error;
    }
  }

  async deleteOffer(user: PublicUser, offerId: string): Promise<void> {
    if (!(await this.repository.deleteOffer(offerId, user.id))) {
      const offer = await this.repository.getOfferOwner(offerId);
      if (!offer) throw notFound('Offer not found');
      if (offer.delegatorId !== user.id) throw notOwner();
      throw invalidStatus(
        'Only draft offers without applications can be deleted',
      );
    }
  }

  async publishOffer(
    user: PublicUser,
    offerId: string,
  ): Promise<{ publishedTaskCount: number; overBudget: boolean }> {
    const result = await this.repository.publishOffer(offerId, user.id);
    if (!result) await this.assertOwnedOffer(user.id, offerId);
    if (result!.publishedTaskCount === 0) {
      throw invalidStatus('At least one complete task is required');
    }
    return result!;
  }

  async createTask(
    user: PublicUser,
    offerId: string,
    dto: CreateTaskDto,
  ): Promise<TaskRecord> {
    validateDeadline(dto.deadline);
    validateBudget(dto.minBudget, dto.maxBudget);

    try {
      const task = await this.repository.createTask(offerId, user.id, dto);
      if (!task) await this.assertOwnedOffer(user.id, offerId);
      return task!;
    } catch (error) {
      if (error instanceof TaskLimitError) {
        throw invalidStatus('An offer cannot contain more than ten tasks');
      }
      if (error instanceof TaskNameConflictError) {
        throw conflict('Task name already exists in this offer');
      }
      if (isUniqueViolation(error)) {
        throw conflict('Task name already exists in this offer');
      }
      throw error;
    }
  }

  async listTasks(user: PublicUser, offerId: string): Promise<TaskRecord[]> {
    const owner = await this.repository.getOfferOwner(offerId);
    if (!owner) throw notFound('Offer not found');
    const tasks = await this.repository.listTasks(
      offerId,
      user.id,
      owner.delegatorId === user.id,
    );
    if (!tasks) throw notFound('Offer not found');
    return tasks;
  }

  async getTask(user: PublicUser, taskId: string): Promise<TaskRecord> {
    const task = await this.repository.getTask(
      taskId,
      user.id,
      user.role === 'collaborator' || user.role === 'both',
    );
    if (!task) throw notFound('Task not found');
    return task;
  }

  async updateTask(
    user: PublicUser,
    taskId: string,
    dto: UpdateTaskDto,
  ): Promise<TaskRecord> {
    if (dto.deadline) validateDeadline(dto.deadline);
    if (dto.minBudget !== undefined && dto.maxBudget !== undefined) {
      validateBudget(dto.minBudget, dto.maxBudget);
    }
    try {
      const task = await this.repository.updateTask(taskId, user.id, dto);
      if (!task) await this.assertOwnedTask(user.id, taskId);
      return task!;
    } catch (error) {
      if (error instanceof TaskStateError) {
        throw invalidStatus('Only draft tasks can be edited');
      }
      if (error instanceof TaskNameConflictError) {
        throw conflict('Task name already exists in this offer');
      }
      if (error instanceof BudgetRangeError) {
        throw validationError('maxBudget', 'INVALID_VALUE');
      }
      if (isUniqueViolation(error)) {
        throw conflict('Task name already exists in this offer');
      }
      throw error;
    }
  }

  async deleteTask(user: PublicUser, taskId: string): Promise<void> {
    if (!(await this.repository.deleteTask(taskId, user.id))) {
      const task = await this.repository.getTaskOwner(taskId);
      if (!task) throw notFound('Task not found');
      if (task.delegatorId !== user.id) throw notOwner();
      throw invalidStatus(
        'Only draft tasks without applications can be deleted',
      );
    }
  }

  async publishTask(user: PublicUser, taskId: string): Promise<TaskRecord> {
    const task = await this.repository.publishTask(taskId, user.id);
    if (!task) {
      await this.assertOwnedTask(user.id, taskId);
      throw invalidStatus('Task is incomplete or cannot be published');
    }
    return task;
  }

  async replaceTaskSkills(
    user: PublicUser,
    taskId: string,
    skillIds: string[],
  ): Promise<TaskRecord> {
    if (new Set(skillIds).size !== skillIds.length) {
      throw conflict('Duplicate task skill');
    }
    try {
      const task = await this.repository.replaceTaskSkills(
        taskId,
        user.id,
        skillIds,
      );
      if (!task) await this.assertOwnedTask(user.id, taskId);
      return task!;
    } catch (error) {
      if (error instanceof MissingTaskSkillError) {
        throw notFound('Skill not found');
      }
      if (isUniqueViolation(error)) {
        throw conflict('Duplicate task skill');
      }
      throw error;
    }
  }

  listSkills() {
    return this.repository.listSkills();
  }

  listOpenTasks(
    user: PublicUser,
    page: number,
    limit: number,
    search: string | undefined,
    skillIds: string[],
  ): Promise<{ items: OpenTaskRecord[]; total: number }> {
    return this.repository.listOpenTasks(
      user.id,
      page,
      limit,
      search,
      skillIds,
    );
  }

  private async assertOwnedOffer(
    userId: string,
    offerId: string,
  ): Promise<void> {
    const offer = await this.repository.getOfferOwner(offerId);
    if (!offer) throw notFound('Offer not found');
    if (offer.delegatorId !== userId) throw notOwner();
  }

  private async assertOwnedTask(userId: string, taskId: string): Promise<void> {
    const task = await this.repository.getTaskOwner(taskId);
    if (!task) throw notFound('Task not found');
    if (task.delegatorId !== userId) throw notOwner();
  }
}

function validateBudget(minimum: number, maximum: number): void {
  if (
    !Number.isInteger(minimum) ||
    !Number.isInteger(maximum) ||
    minimum <= 0 ||
    maximum <= 0 ||
    minimum >= maximum
  ) {
    throw validationError('maxBudget', 'INVALID_VALUE');
  }
}

function validateDeadline(value: string): void {
  const date = new Date(value);
  const today = new Date();
  const earliest = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate() + 1,
  );
  if (Number.isNaN(date.getTime()) || date.getTime() < earliest) {
    throw validationError('deadline', 'INVALID_VALUE');
  }
}

function validationError(
  field: string,
  code: string,
  params?: Record<string, string | number | boolean>,
): AppException {
  return new AppException({
    statusCode: 400,
    code: ErrorCode.VALIDATION_ERROR,
    message: 'Request validation failed',
    fieldErrors: { [field]: { code, ...(params ? { params } : {}) } },
  });
}

function notFound(message: string): AppException {
  return new AppException({
    statusCode: 404,
    code: ErrorCode.RESOURCE_NOT_FOUND,
    message,
  });
}

function notOwner(): AppException {
  return new AppException({
    statusCode: 403,
    code: ErrorCode.NOT_OWNER,
    message: 'Resource is owned by another user',
  });
}

function conflict(message: string): AppException {
  return new AppException({
    statusCode: 409,
    code: ErrorCode.CONFLICT,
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
