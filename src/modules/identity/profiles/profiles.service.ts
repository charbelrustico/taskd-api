import { Injectable } from '@nestjs/common';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import type { PublicUser } from '../auth/types/registration';
import type {
  ExperienceDto,
  UpdateExperienceDto,
  UpsertCvDto,
} from './profile.dto';
import {
  MissingSkillError,
  ProfileLimitError,
  ProfilesRepository,
} from './profiles.repository';
import type {
  ExperienceRecord,
  JobProfileRecord,
  PublicCollaboratorProfile,
} from './profiles.repository';

@Injectable()
export class ProfilesService {
  constructor(private readonly repository: ProfilesRepository) {}

  listJobProfiles(userId: string): Promise<JobProfileRecord[]> {
    return this.repository.listJobProfiles(userId);
  }

  async createJobProfile(
    userId: string,
    title: string,
  ): Promise<JobProfileRecord> {
    const normalized = title.trim();
    const current = await this.repository.listJobProfiles(userId);

    if (current.length >= 5) {
      throw conflict('Maximum of five job profiles reached');
    }

    if (
      current.some(
        (profile) =>
          profile.title.toLocaleLowerCase() === normalized.toLocaleLowerCase(),
      )
    ) {
      throw conflict('Job profile already exists');
    }

    try {
      return await this.repository.createJobProfile(userId, normalized);
    } catch (error) {
      if (error instanceof ProfileLimitError) {
        throw conflict('Maximum of five job profiles reached');
      }
      if (isUniqueViolation(error)) {
        throw conflict('Job profile already exists');
      }
      throw error;
    }
  }

  async updateJobProfile(
    userId: string,
    id: string,
    title: string,
  ): Promise<JobProfileRecord> {
    if (!title?.trim()) {
      throw new AppException({
        statusCode: 400,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Job profile title is required',
        fieldErrors: { title: { code: 'REQUIRED' } },
      });
    }

    const normalized = title.trim();
    const profiles = await this.repository.listJobProfiles(userId);

    if (!profiles.some((profile) => profile.id === id)) {
      throw notFound();
    }

    if (
      profiles.some(
        (profile) =>
          profile.id !== id &&
          profile.title.toLocaleLowerCase() === normalized.toLocaleLowerCase(),
      )
    ) {
      throw conflict('Job profile already exists');
    }

    try {
      const updated = await this.repository.updateJobProfile(
        userId,
        id,
        normalized,
      );
      if (!updated) {
        throw notFound();
      }
      return updated;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('Job profile already exists');
      }
      throw error;
    }
  }

  async deleteJobProfile(userId: string, id: string): Promise<void> {
    if (!(await this.repository.deleteJobProfile(userId, id))) {
      throw notFound();
    }
  }

  getCv(userId: string) {
    return this.repository.getCv(userId);
  }

  async upsertCv(userId: string, dto: UpsertCvDto) {
    return this.repository.upsertCv(
      userId,
      dto.function.trim(),
      dto.biography?.trim() || null,
    );
  }

  async createExperience(
    userId: string,
    dto: ExperienceDto,
  ): Promise<ExperienceRecord> {
    validateExperience(dto.startDate, dto.endDate);
    const experience = await this.repository.createExperience(userId, {
      ...dto,
      name: dto.name.trim(),
      activity: dto.activity?.trim() || null,
    });

    if (!experience) {
      throw notFound('CV not found');
    }

    return experience;
  }

  async updateExperience(
    userId: string,
    id: string,
    dto: UpdateExperienceDto,
  ): Promise<ExperienceRecord> {
    const current = await this.repository.findExperience(userId, id);

    if (!current) {
      throw notFound('Experience not found');
    }

    const merged = {
      ...current,
      name: dto.name?.trim() ?? current.name,
      startDate: dto.startDate ?? current.startDate,
      endDate: dto.endDate === undefined ? current.endDate : dto.endDate,
      activity:
        dto.activity === undefined
          ? current.activity
          : dto.activity?.trim() || null,
    };
    validateExperience(merged.startDate, merged.endDate);

    const updated = await this.repository.updateExperience(userId, id, merged);

    if (!updated) {
      throw notFound('Experience not found');
    }

    return updated;
  }

  async deleteExperience(userId: string, id: string): Promise<void> {
    if (!(await this.repository.deleteExperience(userId, id))) {
      throw notFound('Experience not found');
    }
  }

  async replaceCvSkills(
    userId: string,
    skills: Parameters<ProfilesRepository['replaceCvSkills']>[1],
  ): Promise<void> {
    const ids = skills.map((skill) => skill.skillId);
    if (new Set(ids).size !== ids.length) {
      throw conflict('Duplicate CV skill');
    }

    try {
      if (!(await this.repository.replaceCvSkills(userId, skills))) {
        throw notFound('CV not found');
      }
    } catch (error) {
      if (error instanceof MissingSkillError) {
        throw new AppException({
          statusCode: 404,
          code: ErrorCode.RESOURCE_NOT_FOUND,
          message: 'Skill not found',
        });
      }
      if (isUniqueViolation(error)) {
        throw conflict('Duplicate CV skill');
      }
      throw error;
    }
  }

  isProfileComplete(userId: string): Promise<boolean> {
    return this.repository.isProfileComplete(userId);
  }

  async getPublicProfile(
    requester: PublicUser,
    collaboratorId: string,
  ): Promise<PublicCollaboratorProfile> {
    const profile = await this.repository.getPublicProfile(
      requester.id,
      collaboratorId,
      requester.role === 'delegator' || requester.role === 'both',
    );

    if (!profile) {
      throw notFound('Collaborator profile not found');
    }

    return profile;
  }
}

function validateExperience(
  startDate: string,
  endDate: string | null | undefined,
): void {
  const now = new Date();
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = endDate ? new Date(`${endDate}T00:00:00.000Z`) : null;
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  if (
    Number.isNaN(start.getTime()) ||
    start > today ||
    (end !== null &&
      (Number.isNaN(end.getTime()) || end > today || end < start))
  ) {
    throw new AppException({
      statusCode: 400,
      code: ErrorCode.VALIDATION_ERROR,
      message: 'Experience dates are invalid',
      fieldErrors: {
        ...(start > today ? { startDate: { code: 'INVALID_VALUE' } } : {}),
        ...(end && end > today ? { endDate: { code: 'INVALID_VALUE' } } : {}),
        ...(end && end < start ? { endDate: { code: 'INVALID_VALUE' } } : {}),
      },
    });
  }
}

function conflict(message: string): AppException {
  return new AppException({
    statusCode: 409,
    code: ErrorCode.CONFLICT,
    message,
  });
}

function notFound(message = 'Resource not found'): AppException {
  return new AppException({
    statusCode: 404,
    code: ErrorCode.RESOURCE_NOT_FOUND,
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
