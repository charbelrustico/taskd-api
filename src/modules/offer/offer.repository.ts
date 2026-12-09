import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { PG_POOL } from '../../database/database.constants';
import type {
  CreateOfferDto,
  CreateTaskDto,
  UpdateOfferDto,
  UpdateTaskDto,
} from './offer.dto';

export type OfferStatus = 'draft' | 'pending' | 'in_progress' | 'completed';

export interface OfferRecord {
  id: string;
  name: string;
  minBudget: number;
  maxBudget: number;
  currency: string;
  description: string | null;
  status: OfferStatus;
  taskCount: number;
  applicationCount: number;
  createdAt: Date;
}

export interface TaskRecord {
  id: string;
  name: string;
  description: string;
  deadline: Date;
  status: string;
  minBudget: number | null;
  maxBudget: number | null;
  requiredLevel: string | null;
  placesCount: number;
  offerId: string;
  skills: SkillRecord[];
}

export interface SkillRecord {
  id: string;
  name: string;
}

export interface OfferOwnerRecord {
  id: string;
  delegatorId: string;
}

export interface OpenTaskRecord extends TaskRecord {
  offerName: string;
  delegatorId: string;
  delegatorName: string;
  remainingPlaces: number;
  hasQuiz: boolean;
  questionCount: number;
  alreadyApplied: boolean;
}

@Injectable()
export class OfferRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async createOffer(
    delegatorId: string,
    input: CreateOfferDto,
  ): Promise<OfferRecord> {
    const result = await this.pool.query<OfferRow>(
      `INSERT INTO offer.offers
         (name, min_budget, max_budget, currency, description, delegator_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, min_budget, max_budget, currency, description, created_at`,
      [
        input.name,
        input.minBudget,
        input.maxBudget,
        input.currency,
        input.description ?? null,
        delegatorId,
      ],
    );
    return mapOffer(result.rows[0], 'draft', 0, 0);
  }

  async listMyOffers(
    delegatorId: string,
    page: number,
    limit: number,
    search?: string,
  ): Promise<{ items: OfferRecord[]; total: number }> {
    const result = await this.pool.query<OfferListRow>(
      `WITH filtered AS (
         SELECT o.id, o.name, o.min_budget, o.max_budget, o.currency,
                o.description, o.created_at,
                count(DISTINCT t.id)::int AS task_count,
                count(DISTINCT (a.collaborator_id, a.task_id))::int AS application_count,
                CASE
                  WHEN count(t.id) FILTER (WHERE t.status = 'published') = 0 THEN 'draft'
                  WHEN bool_and(t.status IN ('closed', 'cancelled')) THEN 'completed'
                  WHEN bool_or(t.status IN ('assigned','in_progress','delivered','validated','disputed')) THEN 'in_progress'
                  ELSE 'pending'
                END AS status
         FROM offer.offers o
         LEFT JOIN offer.tasks t ON t.offer_id = o.id
         LEFT JOIN offer.applications a ON a.task_id = t.id
         WHERE o.delegator_id = $1
           AND ($2::text IS NULL OR o.name ILIKE '%' || $2 || '%' OR COALESCE(o.description, '') ILIKE '%' || $2 || '%')
         GROUP BY o.id
       )
       SELECT *, count(*) OVER()::int AS total_count
       FROM filtered
       ORDER BY created_at DESC, id
       LIMIT $3 OFFSET $4`,
      [delegatorId, search?.trim() || null, limit, (page - 1) * limit],
    );

    return {
      items: result.rows.map((row) =>
        mapOffer(row, row.status, row.task_count, row.application_count),
      ),
      total: result.rows[0]?.total_count ?? 0,
    };
  }

  async getOffer(
    offerId: string,
    userId: string,
    canCollaborate: boolean,
  ): Promise<OfferRecord | null> {
    const result = await this.pool.query<OfferListRow>(
      `SELECT o.id, o.name, o.min_budget, o.max_budget, o.currency,
              o.description, o.created_at,
              count(DISTINCT t.id)::int AS task_count,
              count(DISTINCT (a.collaborator_id, a.task_id))::int AS application_count,
              CASE
                WHEN count(t.id) FILTER (WHERE t.status = 'published') = 0 THEN 'draft'
                WHEN bool_and(t.status IN ('closed', 'cancelled')) THEN 'completed'
                WHEN bool_or(t.status IN ('assigned','in_progress','delivered','validated','disputed')) THEN 'in_progress'
                ELSE 'pending'
              END AS status
       FROM offer.offers o
       LEFT JOIN offer.tasks t ON t.offer_id = o.id
       LEFT JOIN offer.applications a ON a.task_id = t.id
       WHERE o.id = $1
         AND (o.delegator_id = $2 OR ($3 = true AND t.status IN ('published','selecting')))
       GROUP BY o.id
       HAVING o.delegator_id = $2
          OR count(t.id) FILTER (WHERE t.status IN ('published','selecting')) > 0`,
      [offerId, userId, canCollaborate],
    );
    const row = result.rows[0];
    return row
      ? mapOffer(row, row.status, row.task_count, row.application_count)
      : null;
  }

  async getOfferOwner(offerId: string): Promise<OfferOwnerRecord | null> {
    const result = await this.pool.query<OfferOwnerRecord>(
      'SELECT id, delegator_id AS "delegatorId" FROM offer.offers WHERE id = $1',
      [offerId],
    );
    return result.rows[0] ?? null;
  }

  async updateOffer(
    offerId: string,
    delegatorId: string,
    input: UpdateOfferDto,
  ): Promise<OfferRecord | null> {
    const currentResult = await this.pool.query<OfferRow>(
      `SELECT id, name, min_budget, max_budget, currency, description, created_at
       FROM offer.offers WHERE id = $1 AND delegator_id = $2`,
      [offerId, delegatorId],
    );
    const current = currentResult.rows[0];
    if (!current) return null;

    const minBudget = input.minBudget ?? Number(current.min_budget);
    const maxBudget = input.maxBudget ?? Number(current.max_budget);
    validateBudget(minBudget, maxBudget);

    const result = await this.pool.query<OfferRow>(
      `UPDATE offer.offers
       SET name = $3, min_budget = $4, max_budget = $5,
           currency = $6, description = $7
       WHERE id = $1 AND delegator_id = $2
       RETURNING id, name, min_budget, max_budget, currency, description, created_at`,
      [
        offerId,
        delegatorId,
        input.name ?? current.name,
        minBudget,
        maxBudget,
        input.currency ?? current.currency,
        input.description === undefined
          ? current.description
          : input.description,
      ],
    );
    return result.rows[0] ? mapOffer(result.rows[0], 'draft', 0, 0) : null;
  }

  async deleteOffer(offerId: string, delegatorId: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const owner = await client.query(
        'SELECT id FROM offer.offers WHERE id = $1 AND delegator_id = $2 FOR UPDATE',
        [offerId, delegatorId],
      );
      if (!owner.rowCount) {
        await client.query('ROLLBACK');
        return false;
      }

      const blocked = await client.query(
        `SELECT 1
         FROM offer.tasks t
         WHERE t.offer_id = $1
           AND (t.status <> 'draft' OR EXISTS (
             SELECT 1 FROM offer.applications a WHERE a.task_id = t.id
           ))
         LIMIT 1`,
        [offerId],
      );
      if (blocked.rowCount) {
        await client.query('ROLLBACK');
        return false;
      }

      await client.query('DELETE FROM offer.tasks WHERE offer_id = $1', [
        offerId,
      ]);
      const result = await client.query(
        'DELETE FROM offer.offers WHERE id = $1 AND delegator_id = $2',
        [offerId, delegatorId],
      );
      await client.query('COMMIT');
      return (result.rowCount ?? 0) > 0;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async publishOffer(
    offerId: string,
    delegatorId: string,
  ): Promise<{ publishedTaskCount: number; overBudget: boolean } | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const owner = await client.query(
        'SELECT id FROM offer.offers WHERE id = $1 AND delegator_id = $2 FOR UPDATE',
        [offerId, delegatorId],
      );
      if (!owner.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }

      const tasks = await client.query<{
        id: string;
        complete: boolean;
        max_budget: number | null;
      }>(
        `SELECT t.id, t.max_budget,
                (t.min_budget IS NOT NULL AND t.max_budget IS NOT NULL
                 AND t.required_level IS NOT NULL
                 AND t.deadline >= date_trunc('day', now()) + interval '1 day'
                 AND (SELECT count(*) FROM offer.task_skills ts WHERE ts.task_id = t.id) BETWEEN 1 AND 8) AS complete
         FROM offer.tasks t WHERE t.offer_id = $1 AND t.status = 'draft'
         FOR UPDATE`,
        [offerId],
      );
      const complete = tasks.rows.filter((task) => task.complete);
      if (complete.length === 0) {
        await client.query('ROLLBACK');
        return { publishedTaskCount: 0, overBudget: false };
      }

      await client.query(
        `UPDATE offer.tasks SET status = 'published'
         WHERE id = ANY($1::uuid[])`,
        [complete.map((task) => task.id)],
      );
      const offer = await client.query<{ max_budget: number }>(
        'SELECT max_budget FROM offer.offers WHERE id = $1',
        [offerId],
      );
      const total = complete.reduce(
        (sum, task) => sum + Number(task.max_budget ?? 0),
        0,
      );
      await client.query('COMMIT');
      return {
        publishedTaskCount: complete.length,
        overBudget: total > Number(offer.rows[0].max_budget),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createTask(
    offerId: string,
    delegatorId: string,
    input: CreateTaskDto,
  ): Promise<TaskRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const owner = await client.query(
        'SELECT id FROM offer.offers WHERE id = $1 AND delegator_id = $2 FOR UPDATE',
        [offerId, delegatorId],
      );
      if (!owner.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }
      const count = await client.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM offer.tasks WHERE offer_id = $1',
        [offerId],
      );
      if (count.rows[0].count >= 10) throw new TaskLimitError();
      if (await taskNameExists(client, offerId, input.name)) {
        throw new TaskNameConflictError();
      }

      const result = await client.query<TaskRow>(
        `INSERT INTO offer.tasks
           (name, description, deadline, min_budget, max_budget,
            required_level, places_count, offer_id, status)
         VALUES ($1, $2, $3::timestamptz, $4, $5, $6, $7, $8, 'draft')
         RETURNING id, name, description, deadline, status, min_budget, max_budget,
                   required_level, places_count, offer_id`,
        [
          input.name,
          input.description,
          input.deadline,
          input.minBudget,
          input.maxBudget,
          input.requiredLevel,
          input.placesCount ?? 1,
          offerId,
        ],
      );
      await client.query('COMMIT');
      return mapTask(result.rows[0], []);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listTasks(
    offerId: string,
    userId: string,
    isOwner: boolean,
  ): Promise<TaskRecord[] | null> {
    const access = await this.pool.query(
      `SELECT 1 FROM offer.offers o
       WHERE o.id = $1
         AND (o.delegator_id = $2 OR ($3 = false AND EXISTS (
           SELECT 1 FROM offer.tasks t
           WHERE t.offer_id = o.id AND t.status IN ('published','selecting')
         )))`,
      [offerId, userId, isOwner],
    );
    if (!access.rowCount) return null;

    const result = await this.pool.query<TaskRow>(
      `SELECT t.id, t.name, t.description, t.deadline, t.status, t.min_budget,
              t.max_budget, t.required_level, t.places_count, t.offer_id
       FROM offer.tasks t
       WHERE t.offer_id = $1
         AND ($3::boolean OR t.status IN ('published','selecting'))
       ORDER BY t.created_at, t.id`,
      [offerId, userId, isOwner],
    );
    return Promise.all(result.rows.map((row) => this.mapTaskWithSkills(row)));
  }

  async getTask(
    taskId: string,
    userId: string,
    canDelegate: boolean,
  ): Promise<TaskRecord | null> {
    const result = await this.pool.query<TaskRow>(
      `SELECT t.id, t.name, t.description, t.deadline, t.status, t.min_budget,
              t.max_budget, t.required_level, t.places_count, t.offer_id
       FROM offer.tasks t
       JOIN offer.offers o ON o.id = t.offer_id
       WHERE t.id = $1
         AND (o.delegator_id = $2 OR ($3 = false AND t.status IN ('published','selecting')
           AND t.deadline >= now()))`,
      [taskId, userId, canDelegate],
    );
    const row = result.rows[0];
    return row ? this.mapTaskWithSkills(row) : null;
  }

  async getTaskOwner(
    taskId: string,
  ): Promise<{ taskId: string; delegatorId: string; status: string } | null> {
    const result = await this.pool.query<{
      taskId: string;
      delegatorId: string;
      status: string;
    }>(
      `SELECT t.id AS "taskId", o.delegator_id AS "delegatorId", t.status
       FROM offer.tasks t JOIN offer.offers o ON o.id = t.offer_id
       WHERE t.id = $1`,
      [taskId],
    );
    return result.rows[0] ?? null;
  }

  async updateTask(
    taskId: string,
    delegatorId: string,
    input: UpdateTaskDto,
  ): Promise<TaskRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<TaskRow>(
        `SELECT t.id, t.name, t.description, t.deadline, t.status, t.min_budget,
                t.max_budget, t.required_level, t.places_count, t.offer_id
         FROM offer.tasks t JOIN offer.offers o ON o.id = t.offer_id
         WHERE t.id = $1 AND o.delegator_id = $2
         FOR UPDATE OF o, t`,
        [taskId, delegatorId],
      );
      const row = current.rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return null;
      }
      if (row.status !== 'draft') throw new TaskStateError();

      const minBudget = input.minBudget ?? row.min_budget;
      const maxBudget = input.maxBudget ?? row.max_budget;
      validateBudget(Number(minBudget), Number(maxBudget));
      const nextName = input.name ?? row.name;
      if (await taskNameExists(client, row.offer_id, nextName, taskId)) {
        throw new TaskNameConflictError();
      }

      const result = await client.query<TaskRow>(
        `UPDATE offer.tasks t
         SET name = $3, description = $4, deadline = $5::timestamptz,
             min_budget = $6, max_budget = $7, required_level = $8,
             places_count = $9
         FROM offer.offers o
         WHERE t.id = $1 AND o.id = t.offer_id AND o.delegator_id = $2
           AND t.status = 'draft'
         RETURNING t.id, t.name, t.description, t.deadline, t.status, t.min_budget,
                   t.max_budget, t.required_level, t.places_count, t.offer_id`,
        [
          taskId,
          delegatorId,
          input.name ?? row.name,
          input.description ?? row.description,
          input.deadline ?? row.deadline,
          minBudget,
          maxBudget,
          input.requiredLevel ?? row.required_level,
          input.placesCount ?? row.places_count,
        ],
      );
      await client.query('COMMIT');
      return result.rows[0] ? this.mapTaskWithSkills(result.rows[0]) : null;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteTask(taskId: string, delegatorId: string): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM offer.tasks t
       USING offer.offers o
       WHERE t.id = $1 AND t.offer_id = o.id AND o.delegator_id = $2
         AND t.status = 'draft'
         AND NOT EXISTS (SELECT 1 FROM offer.applications a WHERE a.task_id = t.id)`,
      [taskId, delegatorId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async publishTask(
    taskId: string,
    delegatorId: string,
  ): Promise<TaskRecord | null> {
    const result = await this.pool.query<TaskRow>(
      `UPDATE offer.tasks t
       SET status = 'published'
       FROM offer.offers o
       WHERE t.id = $1 AND t.offer_id = o.id AND o.delegator_id = $2
         AND t.status = 'draft'
         AND t.min_budget IS NOT NULL AND t.max_budget IS NOT NULL
         AND t.required_level IS NOT NULL
         AND t.deadline >= date_trunc('day', now()) + interval '1 day'
         AND (SELECT count(*) FROM offer.task_skills ts WHERE ts.task_id = t.id) BETWEEN 1 AND 8
       RETURNING t.id, t.name, t.description, t.deadline, t.status, t.min_budget,
                 t.max_budget, t.required_level, t.places_count, t.offer_id`,
      [taskId, delegatorId],
    );
    return result.rows[0] ? this.mapTaskWithSkills(result.rows[0]) : null;
  }

  async replaceTaskSkills(
    taskId: string,
    delegatorId: string,
    skillIds: string[],
  ): Promise<TaskRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const task = await client.query<{ id: string; offer_id: string }>(
        `SELECT t.id, t.offer_id
         FROM offer.tasks t
         JOIN offer.offers o ON o.id = t.offer_id
         WHERE t.id = $1 AND o.delegator_id = $2 AND t.status = 'draft'
         FOR UPDATE`,
        [taskId, delegatorId],
      );
      if (!task.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }
      const found = await client.query<{ id: string }>(
        'SELECT id FROM offer.skills WHERE id = ANY($1::uuid[])',
        [skillIds],
      );
      if (found.rowCount !== skillIds.length) throw new MissingTaskSkillError();

      await client.query('DELETE FROM offer.task_skills WHERE task_id = $1', [
        taskId,
      ]);
      for (const skillId of skillIds) {
        await client.query(
          'INSERT INTO offer.task_skills (task_id, skill_id) VALUES ($1, $2)',
          [taskId, skillId],
        );
      }
      await client.query('COMMIT');
      const result = await this.pool.query<TaskRow>(
        `SELECT id, name, description, deadline, status, min_budget, max_budget,
                required_level, places_count, offer_id
         FROM offer.tasks WHERE id = $1`,
        [taskId],
      );
      return result.rows[0] ? this.mapTaskWithSkills(result.rows[0]) : null;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listSkills(): Promise<SkillRecord[]> {
    const result = await this.pool.query<SkillRecord>(
      'SELECT id, name FROM offer.skills ORDER BY lower(name), id',
    );
    return result.rows;
  }

  async listOpenTasks(
    collaboratorId: string,
    page: number,
    limit: number,
    search: string | undefined,
    skillIds: string[],
  ): Promise<{ items: OpenTaskRecord[]; total: number }> {
    const result = await this.pool.query<OpenTaskRow>(
      `WITH open_tasks AS (
         SELECT t.id, t.name, t.description, t.deadline, t.status,
                t.min_budget, t.max_budget, t.required_level, t.places_count,
                t.offer_id, o.name AS offer_name, o.delegator_id,
                u.first_name || ' ' || u.last_name AS delegator_name,
                t.places_count - count(a.collaborator_id) FILTER (WHERE a.status = 'selected')::int AS remaining_places,
                (q.id IS NOT NULL) AS has_quiz,
                (SELECT count(*)::int FROM offer.questions qq WHERE qq.quiz_id = q.id) AS question_count,
                EXISTS (
                  SELECT 1 FROM offer.applications own
                  WHERE own.task_id = t.id AND own.collaborator_id = $1
                ) AS already_applied
         FROM offer.tasks t
         JOIN offer.offers o ON o.id = t.offer_id
         JOIN identity.users u ON u.id = o.delegator_id
         LEFT JOIN offer.applications a ON a.task_id = t.id
         LEFT JOIN offer.quizzes q ON q.task_id = t.id
         WHERE t.status IN ('published', 'selecting')
           AND t.deadline >= now()
             AND ($4::text IS NULL OR
               translate(lower(
                 t.name || ' ' || t.description || ' ' || o.name || ' ' ||
                 COALESCE((SELECT string_agg(s.name, ' ') FROM offer.task_skills ts
                           JOIN offer.skills s ON s.id = ts.skill_id
                           WHERE ts.task_id = t.id), '')
               ), 'àáâãäåçéèêëíìîïñóòôõöúùûüýÿ',
                    'aaaaaac' || 'eeee' || 'iiii' || 'n' || 'ooooo' || 'uuuu' || 'yy')
               LIKE '%' || translate(lower($4),
                 'àáâãäåçéèêëíìîïñóòôõöúùûüýÿ',
                 'aaaaaac' || 'eeee' || 'iiii' || 'n' || 'ooooo' || 'uuuu' || 'yy') || '%')
           AND (cardinality($5::uuid[]) = 0 OR EXISTS (
             SELECT 1 FROM offer.task_skills ts
             WHERE ts.task_id = t.id AND ts.skill_id = ANY($5::uuid[])
           ))
         GROUP BY t.id, o.id, u.id, q.id
         HAVING count(a.collaborator_id) FILTER (WHERE a.status = 'selected') < t.places_count
       )
       SELECT *, count(*) OVER()::int AS total_count
       FROM open_tasks
       ORDER BY deadline ASC, id
       LIMIT $2 OFFSET $3`,
      [
        collaboratorId,
        limit,
        (page - 1) * limit,
        search?.trim() || null,
        skillIds,
      ],
    );

    const items = await Promise.all(
      result.rows.map(async (row) => ({
        ...(await this.mapTaskWithSkills(row)),
        offerName: row.offer_name,
        delegatorId: row.delegator_id,
        delegatorName: row.delegator_name,
        remainingPlaces: row.remaining_places,
        hasQuiz: row.has_quiz,
        questionCount: row.question_count,
        alreadyApplied: row.already_applied,
      })),
    );

    return {
      items,
      total: result.rows[0]?.total_count ?? 0,
    };
  }

  private async mapTaskWithSkills(row: TaskRow): Promise<TaskRecord> {
    const result = await this.pool.query<SkillRecord>(
      `SELECT s.id, s.name
       FROM offer.task_skills ts
       JOIN offer.skills s ON s.id = ts.skill_id
       WHERE ts.task_id = $1
       ORDER BY lower(s.name), s.id`,
      [row.id],
    );
    return mapTask(row, result.rows);
  }
}

export class TaskStateError extends Error {}
export class MissingTaskSkillError extends Error {}
export class TaskLimitError extends Error {}
export class TaskNameConflictError extends Error {}

async function taskNameExists(
  client: PoolClient,
  offerId: string,
  name: string,
  exceptTaskId?: string,
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM offer.tasks
     WHERE offer_id = $1
       AND ($3::uuid IS NULL OR id <> $3)
       AND lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'))
         = lower(regexp_replace(btrim($2), '[[:space:]]+', ' ', 'g'))
     LIMIT 1`,
    [offerId, name, exceptTaskId ?? null],
  );
  return Boolean(result.rowCount);
}

interface OfferRow {
  id: string;
  name: string;
  min_budget: number;
  max_budget: number;
  currency: string;
  description: string | null;
  created_at: Date;
}

interface OfferListRow extends OfferRow {
  status: OfferStatus;
  task_count: number;
  application_count: number;
  total_count: number;
}

interface TaskRow {
  id: string;
  name: string;
  description: string;
  deadline: Date;
  status: string;
  min_budget: number | null;
  max_budget: number | null;
  required_level: string | null;
  places_count: number;
  offer_id: string;
}

interface OpenTaskRow extends TaskRow {
  offer_name: string;
  delegator_id: string;
  delegator_name: string;
  remaining_places: number;
  has_quiz: boolean;
  question_count: number;
  already_applied: boolean;
  total_count: number;
}

function mapOffer(
  row: OfferRow,
  status: OfferStatus,
  taskCount: number,
  applicationCount: number,
): OfferRecord {
  return {
    id: row.id,
    name: row.name,
    minBudget: Number(row.min_budget),
    maxBudget: Number(row.max_budget),
    currency: row.currency,
    description: row.description,
    status,
    taskCount,
    applicationCount,
    createdAt: row.created_at,
  };
}

function mapTask(row: TaskRow, skills: SkillRecord[]): TaskRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    deadline: row.deadline,
    status: row.status,
    minBudget: row.min_budget === null ? null : Number(row.min_budget),
    maxBudget: row.max_budget === null ? null : Number(row.max_budget),
    requiredLevel: row.required_level,
    placesCount: row.places_count,
    offerId: row.offer_id,
    skills,
  };
}

function validateBudget(minimum: number, maximum: number): void {
  if (
    !Number.isInteger(minimum) ||
    !Number.isInteger(maximum) ||
    minimum <= 0 ||
    maximum <= 0 ||
    minimum >= maximum
  ) {
    throw new BudgetRangeError();
  }
}

export class BudgetRangeError extends Error {}
