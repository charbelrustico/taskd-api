import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { PG_POOL } from '../../../database/database.constants';

export interface ApplicationRecord {
  taskId: string;
  taskName: string;
  offerId: string;
  offerName: string;
  status: string;
  appliedAt: Date;
  motivationMessage: string | null;
  decidedAt: Date | null;
  agreedAmount: number | null;
  respondedAt: Date | null;
  quizScore: number | null;
}

export interface CandidateRecord {
  collaboratorId: string;
  firstName: string;
  lastName: string;
  title: string | null;
  biography: string | null;
  status: string;
  appliedAt: Date;
  motivationMessage: string | null;
  quizScore: number | null;
  decidedAt: Date | null;
}

export interface ApplyResult {
  kind: 'created' | 'quiz-required';
  application?: ApplicationRecord;
  quizId?: string;
  questionCount?: number;
}

@Injectable()
export class ApplicationsRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async createApplication(
    taskId: string,
    collaboratorId: string,
    motivationMessage: string | null,
  ): Promise<ApplyResult | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const taskResult = await client.query<{
        status: string;
        deadline: Date;
        places_count: number;
        delegator_id: string;
        quiz_id: string | null;
      }>(
        `SELECT t.status, t.deadline, t.places_count, o.delegator_id,
                q.id AS quiz_id
         FROM offer.tasks t
         JOIN offer.offers o ON o.id = t.offer_id
         LEFT JOIN offer.quizzes q ON q.task_id = t.id
         WHERE t.id = $1
         FOR UPDATE OF t`,
        [taskId],
      );
      const task = taskResult.rows[0];
      if (!task) {
        await client.query('ROLLBACK');
        return null;
      }
      if (task.delegator_id === collaboratorId) {
        throw new SelfApplicationError();
      }
      const selected = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM offer.applications
         WHERE task_id = $1 AND status = 'selected'`,
        [taskId],
      );
      if (selected.rows[0].count >= task.places_count) {
        throw new TaskFullError();
      }
      assertTaskAcceptsApplications(task.status, task.deadline);

      if (task.quiz_id) {
        const submitted = await client.query(
          `SELECT 1 FROM offer.quiz_attempts
           WHERE quiz_id = $1 AND collaborator_id = $2
             AND submitted_at IS NOT NULL
           ORDER BY started_at DESC LIMIT 1`,
          [task.quiz_id, collaboratorId],
        );
        if (!submitted.rowCount) {
          const count = await client.query<{ count: number }>(
            'SELECT count(*)::int AS count FROM offer.questions WHERE quiz_id = $1',
            [task.quiz_id],
          );
          await client.query('ROLLBACK');
          return {
            kind: 'quiz-required',
            quizId: task.quiz_id,
            questionCount: count.rows[0].count,
          };
        }
      }

      await client.query(
        `INSERT INTO offer.applications
           (collaborator_id, task_id, motivation_message)
         VALUES ($1, $2, $3)`,
        [collaboratorId, taskId, motivationMessage],
      );
      await client.query('COMMIT');
      return {
        kind: 'created',
        application: await this.getApplication(taskId, collaboratorId),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getApplication(
    taskId: string,
    collaboratorId: string,
  ): Promise<ApplicationRecord | undefined> {
    const result = await this.pool.query<ApplicationRow>(
      `${applicationSelectSql()}
       WHERE a.task_id = $1 AND a.collaborator_id = $2`,
      [taskId, collaboratorId],
    );
    return result.rows[0] ? mapApplication(result.rows[0]) : undefined;
  }

  async listMyApplications(
    collaboratorId: string,
  ): Promise<ApplicationRecord[]> {
    const result = await this.pool.query<ApplicationRow>(
      `${applicationSelectSql()}
       WHERE a.collaborator_id = $1
       ORDER BY a.applied_at DESC, a.task_id`,
      [collaboratorId],
    );
    return result.rows.map(mapApplication);
  }

  async withdraw(taskId: string, collaboratorId: string): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE offer.applications
       SET status = 'withdrawn', withdrawn_at = now()
       WHERE task_id = $1 AND collaborator_id = $2 AND status = 'sent'`,
      [taskId, collaboratorId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async listCandidates(
    taskId: string,
    delegatorId: string,
    includeRejected: boolean,
  ): Promise<CandidateRecord[] | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const owner = await client.query(
        `SELECT t.id FROM offer.tasks t
         JOIN offer.offers o ON o.id = t.offer_id
         WHERE t.id = $1 AND o.delegator_id = $2
         FOR UPDATE OF t`,
        [taskId, delegatorId],
      );
      if (!owner.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }
      await expireSelections(client, taskId);
      await client.query('COMMIT');

      const result = await this.pool.query<CandidateRow>(
        `SELECT a.collaborator_id, u.first_name, u.last_name,
                (SELECT jp.title FROM identity.job_profiles jp
                 WHERE jp.collaborator_id = a.collaborator_id
                 ORDER BY jp.rank, jp.created_at, jp.id LIMIT 1) AS title,
                cv.biography, a.status, a.applied_at, a.motivation_message,
                a.decided_at,
                (SELECT qa.score
                 FROM offer.quiz_attempts qa
                 JOIN offer.quizzes q ON q.id = qa.quiz_id
                 WHERE q.task_id = a.task_id
                   AND qa.collaborator_id = a.collaborator_id
                   AND qa.submitted_at IS NOT NULL
                 ORDER BY qa.started_at DESC, qa.id DESC LIMIT 1) AS quiz_score
         FROM offer.applications a
         JOIN identity.users u ON u.id = a.collaborator_id
         LEFT JOIN identity.cvs cv ON cv.collaborator_id = a.collaborator_id
         WHERE a.task_id = $1
           AND ($2::boolean OR a.status <> 'rejected')
         ORDER BY quiz_score DESC NULLS LAST, a.applied_at ASC`,
        [taskId, includeRejected],
      );
      return result.rows.map(mapCandidate);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async accept(
    taskId: string,
    collaboratorId: string,
    delegatorId: string,
    agreedAmount: number,
  ): Promise<'accepted' | 'not-found' | 'invalid' | 'full'> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const task = await client.query<{
        places_count: number;
        status: string;
        deadline: Date;
      }>(
        `SELECT t.places_count, t.status, t.deadline
         FROM offer.tasks t
         JOIN offer.offers o ON o.id = t.offer_id
         WHERE t.id = $1 AND o.delegator_id = $2
         FOR UPDATE OF t`,
        [taskId, delegatorId],
      );
      if (!task.rowCount) {
        await client.query('ROLLBACK');
        return 'not-found';
      }
      await expireSelections(client, taskId);
      const currentTask = await client.query<{ status: string }>(
        'SELECT status FROM offer.tasks WHERE id = $1',
        [taskId],
      );

      const application = await client.query<{ status: string }>(
        `SELECT status FROM offer.applications
         WHERE task_id = $1 AND collaborator_id = $2 FOR UPDATE`,
        [taskId, collaboratorId],
      );
      if (!application.rowCount) {
        await client.query('ROLLBACK');
        return 'not-found';
      }
      if (
        application.rows[0].status !== 'sent' ||
        !['published', 'selecting'].includes(currentTask.rows[0].status) ||
        task.rows[0].deadline.getTime() < Date.now()
      ) {
        await client.query('ROLLBACK');
        return 'invalid';
      }

      const selected = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM offer.applications
         WHERE task_id = $1 AND status = 'selected'`,
        [taskId],
      );
      if (selected.rows[0].count >= task.rows[0].places_count) {
        await client.query('ROLLBACK');
        return 'full';
      }

      await client.query(
        `UPDATE offer.applications
         SET status = 'selected', decided_at = now(), agreed_amount = $3
         WHERE task_id = $1 AND collaborator_id = $2`,
        [taskId, collaboratorId, agreedAmount],
      );
      const nextStatus =
        selected.rows[0].count + 1 >= task.rows[0].places_count
          ? 'assigned'
          : 'selecting';
      await client.query('UPDATE offer.tasks SET status = $2 WHERE id = $1', [
        taskId,
        nextStatus,
      ]);
      await client.query('COMMIT');
      return 'accepted';
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async reject(
    taskId: string,
    collaboratorId: string,
    delegatorId: string,
    reason: string | null,
  ): Promise<'rejected' | 'not-found' | 'invalid'> {
    const result = await this.pool.query(
      `UPDATE offer.applications a
       SET status = 'rejected', decided_at = now(), rejection_reason = $4
       FROM offer.tasks t
       JOIN offer.offers o ON o.id = t.offer_id
       WHERE a.task_id = $1 AND a.collaborator_id = $2
         AND a.task_id = t.id AND o.delegator_id = $3 AND a.status = 'sent'`,
      [taskId, collaboratorId, delegatorId, reason],
    );
    if ((result.rowCount ?? 0) > 0) return 'rejected';

    const application = await this.pool.query(
      `SELECT 1 FROM offer.applications a
       JOIN offer.tasks t ON t.id = a.task_id
       JOIN offer.offers o ON o.id = t.offer_id
       WHERE a.task_id = $1 AND a.collaborator_id = $2
         AND o.delegator_id = $3`,
      [taskId, collaboratorId, delegatorId],
    );
    return application.rowCount ? 'invalid' : 'not-found';
  }

  async respond(
    taskId: string,
    collaboratorId: string,
    response: 'accept' | 'decline',
  ): Promise<'accepted' | 'declined' | 'expired' | 'not-found' | 'invalid'> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const task = await client.query<{ id: string }>(
        'SELECT id FROM offer.tasks WHERE id = $1 FOR UPDATE',
        [taskId],
      );
      if (!task.rowCount) {
        await client.query('ROLLBACK');
        return 'not-found';
      }
      await expireSelections(client, taskId);
      const application = await client.query<{
        status: string;
        decided_at: Date | null;
        responded_at: Date | null;
      }>(
        `SELECT status, decided_at, responded_at
         FROM offer.applications
         WHERE task_id = $1 AND collaborator_id = $2
         FOR UPDATE`,
        [taskId, collaboratorId],
      );
      if (!application.rowCount) {
        await client.query('ROLLBACK');
        return 'not-found';
      }
      const row = application.rows[0];
      if (row.status !== 'selected' || row.responded_at || !row.decided_at) {
        await client.query('ROLLBACK');
        return 'invalid';
      }
      if (Date.now() > row.decided_at.getTime() + 48 * 60 * 60 * 1000) {
        await client.query(
          `UPDATE offer.applications SET status = 'expired'
           WHERE task_id = $1 AND collaborator_id = $2`,
          [taskId, collaboratorId],
        );
        await client.query(
          `UPDATE offer.tasks SET status = 'selecting' WHERE id = $1`,
          [taskId],
        );
        await refreshTaskSelectionStatus(client, taskId);
        await client.query('COMMIT');
        return 'expired';
      }

      if (response === 'decline') {
        await client.query(
          `UPDATE offer.applications
           SET status = 'declined', responded_at = now()
           WHERE task_id = $1 AND collaborator_id = $2`,
          [taskId, collaboratorId],
        );
        await client.query(
          `UPDATE offer.tasks SET status = 'selecting' WHERE id = $1`,
          [taskId],
        );
        await refreshTaskSelectionStatus(client, taskId);
        await client.query('COMMIT');
        return 'declined';
      }

      await client.query(
        `UPDATE offer.applications SET responded_at = now()
         WHERE task_id = $1 AND collaborator_id = $2`,
        [taskId, collaboratorId],
      );
      await client.query('COMMIT');
      return 'accepted';
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}

async function expireSelections(
  client: PoolClient,
  taskId: string,
): Promise<void> {
  await client.query(
    `UPDATE offer.applications
     SET status = 'expired'
     WHERE task_id = $1 AND status = 'selected' AND responded_at IS NULL
       AND decided_at <= now() - interval '48 hours'`,
    [taskId],
  );
  await client.query(
    `UPDATE offer.tasks
     SET status = CASE
       WHEN (SELECT count(*) FROM offer.applications
             WHERE task_id = $1 AND status = 'selected') >= places_count
       THEN 'assigned'
       ELSE 'selecting'
     END
     WHERE id = $1 AND status IN ('assigned', 'selecting')`,
    [taskId],
  );
}

async function refreshTaskSelectionStatus(
  client: PoolClient,
  taskId: string,
): Promise<void> {
  await client.query(
    `UPDATE offer.tasks
     SET status = CASE
       WHEN (SELECT count(*) FROM offer.applications
             WHERE task_id = $1 AND status = 'selected') >= places_count
       THEN 'assigned'
       ELSE 'selecting'
     END
     WHERE id = $1`,
    [taskId],
  );
}

interface ApplicationRow {
  task_id: string;
  task_name: string;
  offer_id: string;
  offer_name: string;
  status: string;
  applied_at: Date;
  motivation_message: string | null;
  decided_at: Date | null;
  agreed_amount: number | null;
  responded_at: Date | null;
  quiz_score: number | null;
}

interface CandidateRow {
  collaborator_id: string;
  first_name: string;
  last_name: string;
  title: string | null;
  biography: string | null;
  status: string;
  applied_at: Date;
  motivation_message: string | null;
  quiz_score: number | null;
  decided_at: Date | null;
}

function applicationSelectSql(): string {
  return `SELECT a.task_id, t.name AS task_name, o.id AS offer_id,
                 o.name AS offer_name, a.status, a.applied_at,
                 a.motivation_message, a.decided_at, a.agreed_amount,
                 a.responded_at,
                 (SELECT qa.score
                  FROM offer.quiz_attempts qa
                  JOIN offer.quizzes q ON q.id = qa.quiz_id
                  WHERE q.task_id = a.task_id
                    AND qa.collaborator_id = a.collaborator_id
                    AND qa.submitted_at IS NOT NULL
                  ORDER BY qa.started_at DESC, qa.id DESC LIMIT 1) AS quiz_score
          FROM offer.applications a
          JOIN offer.tasks t ON t.id = a.task_id
          JOIN offer.offers o ON o.id = t.offer_id`;
}

function mapApplication(row: ApplicationRow): ApplicationRecord {
  return {
    taskId: row.task_id,
    taskName: row.task_name,
    offerId: row.offer_id,
    offerName: row.offer_name,
    status: row.status,
    appliedAt: row.applied_at,
    motivationMessage: row.motivation_message,
    decidedAt: row.decided_at,
    agreedAmount: row.agreed_amount === null ? null : Number(row.agreed_amount),
    respondedAt: row.responded_at,
    quizScore: row.quiz_score === null ? null : Number(row.quiz_score),
  };
}

function mapCandidate(row: CandidateRow): CandidateRecord {
  return {
    collaboratorId: row.collaborator_id,
    firstName: row.first_name,
    lastName: row.last_name,
    title: row.title,
    biography: row.biography,
    status: row.status,
    appliedAt: row.applied_at,
    motivationMessage: row.motivation_message,
    quizScore: row.quiz_score === null ? null : Number(row.quiz_score),
    decidedAt: row.decided_at,
  };
}

function assertTaskAcceptsApplications(status: string, deadline: Date): void {
  if (!['published', 'selecting'].includes(status)) {
    throw new ApplicationTaskClosedError();
  }
  if (deadline.getTime() < Date.now()) {
    throw new ApplicationDeadlineError();
  }
}

export class SelfApplicationError extends Error {}
export class TaskFullError extends Error {}
export class ApplicationTaskClosedError extends Error {}
export class ApplicationDeadlineError extends Error {}
