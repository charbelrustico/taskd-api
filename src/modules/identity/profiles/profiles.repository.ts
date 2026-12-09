import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../../database/database.constants';
import type { CvSkillDto, ExperienceDto } from './profile.dto';

export interface JobProfileRecord {
  id: string;
  title: string;
  rank: number;
}

export interface CvRecord {
  id: string;
  function: string;
  biography: string | null;
  experiences: ExperienceRecord[];
  skills: CvSkillRecord[];
}

export interface ExperienceRecord {
  id: string;
  name: string;
  startDate: string;
  endDate: string | null;
  activity: string | null;
}

export interface CvSkillRecord {
  id: string;
  name: string;
  function: string | null;
}

export interface PublicCollaboratorProfile {
  collaboratorId: string;
  firstName: string;
  lastName: string;
  profession: string;
  email?: string;
  phoneNumber?: string;
  jobProfiles: string[];
  cv: CvRecord | null;
}

@Injectable()
export class ProfilesRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async listJobProfiles(userId: string): Promise<JobProfileRecord[]> {
    const result = await this.pool.query<JobProfileRecord>(
      `SELECT id, title, rank
       FROM identity.job_profiles
       WHERE collaborator_id = $1
       ORDER BY rank, created_at, id`,
      [userId],
    );
    return result.rows;
  }

  async createJobProfile(
    userId: string,
    title: string,
  ): Promise<JobProfileRecord> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      await client.query(
        'SELECT user_id FROM identity.collaborators WHERE user_id = $1 FOR UPDATE',
        [userId],
      );
      const count = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count
         FROM identity.job_profiles WHERE collaborator_id = $1`,
        [userId],
      );

      if (count.rows[0].count >= 5) {
        throw new ProfileLimitError();
      }

      const result = await client.query<JobProfileRecord>(
        `INSERT INTO identity.job_profiles (title, rank, collaborator_id)
         VALUES ($1, $2, $3)
         RETURNING id, title, rank`,
        [title, count.rows[0].count + 1, userId],
      );
      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async updateJobProfile(
    userId: string,
    id: string,
    title: string,
  ): Promise<JobProfileRecord | null> {
    const result = await this.pool.query<JobProfileRecord>(
      `UPDATE identity.job_profiles
       SET title = $3
       WHERE collaborator_id = $1 AND id = $2
       RETURNING id, title, rank`,
      [userId, id, title],
    );
    return result.rows[0] ?? null;
  }

  async deleteJobProfile(userId: string, id: string): Promise<boolean> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      await client.query(
        'SELECT user_id FROM identity.collaborators WHERE user_id = $1 FOR UPDATE',
        [userId],
      );
      const deleted = await client.query<{ rank: number }>(
        `DELETE FROM identity.job_profiles
         WHERE collaborator_id = $1 AND id = $2
         RETURNING rank`,
        [userId, id],
      );

      if (!deleted.rowCount) {
        await client.query('ROLLBACK');
        return false;
      }

      await client.query(
        `WITH ordered AS (
           SELECT id, row_number() OVER (ORDER BY rank, created_at, id)::smallint AS next_rank
           FROM identity.job_profiles
           WHERE collaborator_id = $1
         )
         UPDATE identity.job_profiles p
         SET rank = ordered.next_rank
         FROM ordered
         WHERE p.id = ordered.id`,
        [userId],
      );
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getCv(userId: string): Promise<CvRecord | null> {
    const cvResult = await this.pool.query<{
      id: string;
      function: string;
      biography: string | null;
    }>(
      `SELECT id, function, biography
       FROM identity.cvs
       WHERE collaborator_id = $1`,
      [userId],
    );
    const cv = cvResult.rows[0];

    if (!cv) {
      return null;
    }

    const [experienceResult, skillResult] = await Promise.all([
      this.pool.query<ExperienceRow>(
        `SELECT id, name, start_date::text AS start_date,
                end_date::text AS end_date, activity
         FROM identity.experiences
         WHERE cv_id = $1
         ORDER BY start_date DESC, created_at DESC, id`,
        [cv.id],
      ),
      this.pool.query<CvSkillRecord>(
        `SELECT s.id, s.name, cs.function
         FROM identity.cv_skills cs
         JOIN offer.skills s ON s.id = cs.skill_id
         WHERE cs.cv_id = $1
         ORDER BY lower(s.name), s.id`,
        [cv.id],
      ),
    ]);

    return {
      ...cv,
      experiences: experienceResult.rows.map(mapExperience),
      skills: skillResult.rows,
    };
  }

  async upsertCv(
    userId: string,
    fn: string,
    biography: string | null,
  ): Promise<{ id: string; function: string; biography: string | null }> {
    const result = await this.pool.query<{
      id: string;
      function: string;
      biography: string | null;
    }>(
      `INSERT INTO identity.cvs (function, biography, collaborator_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (collaborator_id) DO UPDATE
         SET function = EXCLUDED.function, biography = EXCLUDED.biography
       RETURNING id, function, biography`,
      [fn, biography, userId],
    );
    return result.rows[0];
  }

  async createExperience(
    userId: string,
    input: ExperienceDto,
  ): Promise<ExperienceRecord | null> {
    const result = await this.pool.query<ExperienceRow>(
      `INSERT INTO identity.experiences (name, start_date, end_date, activity, cv_id)
       SELECT $2, $3::date, $4::date, $5, cv.id
       FROM identity.cvs cv
       WHERE cv.collaborator_id = $1
       RETURNING id, name, start_date::text AS start_date,
                 end_date::text AS end_date, activity`,
      [
        userId,
        input.name,
        input.startDate,
        input.endDate ?? null,
        input.activity ?? null,
      ],
    );
    return result.rows[0] ? mapExperience(result.rows[0]) : null;
  }

  async findExperience(
    userId: string,
    id: string,
  ): Promise<ExperienceRecord | null> {
    const result = await this.pool.query<ExperienceRow>(
      `SELECT e.id, e.name, e.start_date::text AS start_date,
              e.end_date::text AS end_date, e.activity
       FROM identity.experiences e
       JOIN identity.cvs cv ON cv.id = e.cv_id
       WHERE cv.collaborator_id = $1 AND e.id = $2`,
      [userId, id],
    );
    return result.rows[0] ? mapExperience(result.rows[0]) : null;
  }

  async updateExperience(
    userId: string,
    id: string,
    input: ExperienceRecord,
  ): Promise<ExperienceRecord | null> {
    const result = await this.pool.query<ExperienceRow>(
      `UPDATE identity.experiences e
       SET name = $3, start_date = $4::date, end_date = $5::date, activity = $6
       FROM identity.cvs cv
       WHERE cv.id = e.cv_id AND cv.collaborator_id = $1 AND e.id = $2
       RETURNING e.id, e.name, e.start_date::text AS start_date,
                 e.end_date::text AS end_date, e.activity`,
      [userId, id, input.name, input.startDate, input.endDate, input.activity],
    );
    return result.rows[0] ? mapExperience(result.rows[0]) : null;
  }

  async deleteExperience(userId: string, id: string): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM identity.experiences e
       USING identity.cvs cv
       WHERE cv.id = e.cv_id AND cv.collaborator_id = $1 AND e.id = $2`,
      [userId, id],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async replaceCvSkills(
    userId: string,
    skills: CvSkillDto[],
  ): Promise<boolean> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const cvResult = await client.query<{ id: string }>(
        `SELECT id FROM identity.cvs
         WHERE collaborator_id = $1 FOR UPDATE`,
        [userId],
      );
      const cvId = cvResult.rows[0]?.id;

      if (!cvId) {
        await client.query('ROLLBACK');
        return false;
      }

      const skillIds = skills.map((skill) => skill.skillId);
      const found = await client.query<{ id: string }>(
        'SELECT id FROM offer.skills WHERE id = ANY($1::uuid[])',
        [skillIds],
      );

      if (found.rowCount !== skillIds.length) {
        throw new MissingSkillError();
      }

      await client.query('DELETE FROM identity.cv_skills WHERE cv_id = $1', [
        cvId,
      ]);

      for (const skill of skills) {
        await client.query(
          `INSERT INTO identity.cv_skills (cv_id, skill_id, function)
           VALUES ($1, $2, $3)`,
          [cvId, skill.skillId, skill.function ?? null],
        );
      }

      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async isProfileComplete(userId: string): Promise<boolean> {
    const result = await this.pool.query<{ complete: boolean }>(
      `SELECT
         EXISTS (
           SELECT 1 FROM identity.job_profiles jp
           WHERE jp.collaborator_id = $1
         )
         AND EXISTS (
           SELECT 1
           FROM identity.cvs cv
           WHERE cv.collaborator_id = $1
             AND length(trim(cv.function)) > 0
             AND length(trim(COALESCE(cv.biography, ''))) > 0
             AND EXISTS (SELECT 1 FROM identity.experiences e WHERE e.cv_id = cv.id)
             AND EXISTS (SELECT 1 FROM identity.cv_skills cs WHERE cs.cv_id = cv.id)
         ) AS complete`,
      [userId],
    );
    return result.rows[0]?.complete ?? false;
  }

  async getPublicProfile(
    requesterId: string,
    collaboratorId: string,
    requesterCanDelegate: boolean,
  ): Promise<PublicCollaboratorProfile | null> {
    const result = await this.pool.query<{
      id: string;
      first_name: string;
      last_name: string;
      profession: string;
      email: string;
      phone_number: string;
      can_see_contact: boolean;
    }>(
      `SELECT u.id, u.first_name, u.last_name, u.profession, u.email,
              u.phone_number,
              (u.id = $1 OR (
                $3 = true AND EXISTS (
                  SELECT 1
                  FROM offer.applications a
                  JOIN offer.tasks t ON t.id = a.task_id
                  JOIN offer.offers o ON o.id = t.offer_id
                  WHERE a.collaborator_id = u.id AND o.delegator_id = $1
                )
              )) AS can_see_contact
       FROM identity.users u
       JOIN identity.collaborators c ON c.user_id = u.id
       WHERE u.id = $2`,
      [requesterId, collaboratorId, requesterCanDelegate],
    );
    const row = result.rows[0];

    if (!row) {
      return null;
    }

    const [profileResult, cv] = await Promise.all([
      this.listJobProfiles(collaboratorId),
      this.getCv(collaboratorId),
    ]);

    return {
      collaboratorId: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      profession: row.profession,
      ...(row.can_see_contact
        ? { email: row.email, phoneNumber: row.phone_number }
        : {}),
      jobProfiles: profileResult.map((profile) => profile.title),
      cv,
    };
  }
}

export class ProfileLimitError extends Error {}
export class MissingSkillError extends Error {}

interface ExperienceRow {
  id: string;
  name: string;
  start_date: string;
  end_date: string | null;
  activity: string | null;
}

function mapExperience(row: ExperienceRow): ExperienceRecord {
  return {
    id: row.id,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    activity: row.activity,
  };
}
