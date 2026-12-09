import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { PG_POOL } from '../../../database/database.constants';
import type { QuizQuestionInputDto, SaveQuizDto } from './quiz.dto';

export interface QuizQuestionRecord {
  id: string;
  statement: string;
  durationSeconds: number;
  options: QuizOptionRecord[];
}

export interface QuizOptionRecord {
  id: string;
  title: string;
  isCorrect?: boolean;
}

export interface QuizRecord {
  id: string;
  title: string;
  taskId: string;
  questions: QuizQuestionRecord[];
}

export interface QuizAttemptRecord {
  id: string;
  quizId: string;
  startedAt: Date;
  submittedAt: Date | null;
  score: number | null;
  expiresAt: Date;
  questions: AttemptQuestionRecord[];
}

export interface AttemptQuestionRecord extends QuizQuestionRecord {
  answerOptionId: string | null;
  current: boolean;
}

export interface QuizAttemptResult {
  id: string;
  submittedAt: Date;
  score: number;
  totalQuestions: number;
}

@Injectable()
export class QuizRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async saveQuiz(
    taskId: string,
    delegatorId: string,
    input: SaveQuizDto,
  ): Promise<QuizRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const task = await client.query<{ status: string }>(
        `SELECT t.status
         FROM offer.tasks t
         JOIN offer.offers o ON o.id = t.offer_id
         WHERE t.id = $1 AND o.delegator_id = $2
         FOR UPDATE OF t`,
        [taskId, delegatorId],
      );
      if (!task.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }

      const existing = await client.query<{ id: string }>(
        'SELECT id FROM offer.quizzes WHERE task_id = $1 FOR UPDATE',
        [taskId],
      );
      const quizId = existing.rows[0]?.id;

      if (quizId) {
        const attempts = await client.query(
          'SELECT 1 FROM offer.quiz_attempts WHERE quiz_id = $1 LIMIT 1',
          [quizId],
        );
        if (attempts.rowCount) throw new QuizLockedError();
        await client.query(
          'UPDATE offer.quizzes SET title = $2 WHERE id = $1',
          [quizId, input.title],
        );
        await client.query('DELETE FROM offer.questions WHERE quiz_id = $1', [
          quizId,
        ]);
      } else {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO offer.quizzes (title, task_id)
           VALUES ($1, $2) RETURNING id`,
          [input.title, taskId],
        );
        const newQuizId = inserted.rows[0].id;
        const questions = await insertQuestions(
          client,
          newQuizId,
          input.questions,
        );
        await client.query('COMMIT');
        return { id: newQuizId, title: input.title, taskId, questions };
      }

      const questions = await insertQuestions(client, quizId, input.questions);
      await client.query('COMMIT');
      return { id: quizId, title: input.title, taskId, questions };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getQuiz(
    taskId: string,
    userId: string,
    canDelegate: boolean,
  ): Promise<QuizRecord | null> {
    const result = await this.pool.query<{
      quiz_id: string;
      title: string;
      task_id: string;
      delegator_id: string;
      status: string;
      deadline: Date;
    }>(
      `SELECT q.id AS quiz_id, q.title, q.task_id, o.delegator_id,
              t.status, t.deadline
       FROM offer.quizzes q
       JOIN offer.tasks t ON t.id = q.task_id
       JOIN offer.offers o ON o.id = t.offer_id
       WHERE q.task_id = $1
         AND (o.delegator_id = $2 OR ($3 = true AND t.status IN ('published','selecting')
           AND t.deadline >= now()))`,
      [taskId, userId, canDelegate],
    );
    const quiz = result.rows[0];
    if (!quiz) return null;

    const questions = await this.fetchQuestions(
      quiz.quiz_id,
      quiz.delegator_id === userId,
    );
    return {
      id: quiz.quiz_id,
      title: quiz.title,
      taskId: quiz.task_id,
      questions,
    };
  }

  async startOrResumeAttempt(
    taskId: string,
    collaboratorId: string,
  ): Promise<string> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const quiz = await client.query<{
        id: string;
        status: string;
        deadline: Date;
      }>(
        `SELECT q.id, t.status, t.deadline
         FROM offer.quizzes q
         JOIN offer.tasks t ON t.id = q.task_id
         WHERE q.task_id = $1
         FOR UPDATE OF q, t`,
        [taskId],
      );
      const row = quiz.rows[0];
      if (!row) throw new QuizNotFoundError();
      assertTaskOpen(row.status, row.deadline);

      const existing = await client.query<{
        id: string;
        submitted_at: Date | null;
      }>(
        `SELECT id, submitted_at
         FROM offer.quiz_attempts
         WHERE quiz_id = $1 AND collaborator_id = $2
         ORDER BY started_at DESC, id DESC
         LIMIT 1`,
        [row.id, collaboratorId],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].submitted_at)
          throw new QuizAlreadySubmittedError();
        await client.query('COMMIT');
        return existing.rows[0].id;
      }

      const attempt = await client.query<{ id: string }>(
        `INSERT INTO offer.quiz_attempts (quiz_id, collaborator_id)
         VALUES ($1, $2) RETURNING id`,
        [row.id, collaboratorId],
      );
      await client.query('COMMIT');
      return attempt.rows[0].id;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createRetest(
    taskId: string,
    delegatorId: string,
    collaboratorId: string,
  ): Promise<string> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const quiz = await client.query<{ id: string }>(
        `SELECT q.id
         FROM offer.quizzes q
         JOIN offer.tasks t ON t.id = q.task_id
         JOIN offer.offers o ON o.id = t.offer_id
         WHERE q.task_id = $1 AND o.delegator_id = $2
         FOR UPDATE OF q, t, o`,
        [taskId, delegatorId],
      );
      const quizId = quiz.rows[0]?.id;
      if (!quizId) throw new QuizNotFoundError();

      const attempts = await client.query<{
        count: number;
        submitted: boolean;
      }>(
        `SELECT count(*)::int AS count,
                bool_or(submitted_at IS NOT NULL) AS submitted
         FROM offer.quiz_attempts
         WHERE quiz_id = $1 AND collaborator_id = $2`,
        [quizId, collaboratorId],
      );
      if (attempts.rows[0].count !== 1 || !attempts.rows[0].submitted) {
        throw new RetestUnavailableError();
      }
      const application = await client.query(
        `SELECT 1 FROM offer.applications
         WHERE task_id = $1 AND collaborator_id = $2 AND status = 'sent'`,
        [taskId, collaboratorId],
      );
      if (!application.rowCount) throw new RetestUnavailableError();

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO offer.quiz_attempts (quiz_id, collaborator_id)
         VALUES ($1, $2) RETURNING id`,
        [quizId, collaboratorId],
      );
      await client.query('COMMIT');
      return inserted.rows[0].id;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getAttempt(
    attemptId: string,
    collaboratorId: string,
  ): Promise<QuizAttemptRecord | null> {
    const result = await this.pool.query<{
      id: string;
      quiz_id: string;
      started_at: Date;
      submitted_at: Date | null;
      score: number | null;
    }>(
      `SELECT qa.id, qa.quiz_id, qa.started_at, qa.submitted_at, qa.score
       FROM offer.quiz_attempts qa
       WHERE qa.id = $1 AND qa.collaborator_id = $2`,
      [attemptId, collaboratorId],
    );
    const attempt = result.rows[0];
    if (!attempt) return null;

    const [questions, durationResult] = await Promise.all([
      this.fetchQuestions(attempt.quiz_id, false, attempt.id),
      this.pool.query<{ seconds: number }>(
        `SELECT COALESCE(sum(duration_seconds), 0)::int AS seconds
         FROM offer.questions WHERE quiz_id = $1`,
        [attempt.quiz_id],
      ),
    ]);
    const expiresAt = new Date(
      attempt.started_at.getTime() + durationResult.rows[0].seconds * 1000,
    );
    let firstUnanswered = true;
    const withState = questions.map((question) => {
      const current = question.answerOptionId === null && firstUnanswered;
      if (current) firstUnanswered = false;
      if (question.answerOptionId !== null) firstUnanswered = true;
      return { ...question, current };
    });

    return {
      id: attempt.id,
      quizId: attempt.quiz_id,
      startedAt: attempt.started_at,
      submittedAt: attempt.submitted_at,
      score: attempt.score === null ? null : Number(attempt.score),
      expiresAt,
      questions: withState,
    };
  }

  async answerQuestion(
    attemptId: string,
    collaboratorId: string,
    questionId: string,
    optionId: string,
  ): Promise<'saved' | 'expired'> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const attempt = await client.query<{
        quiz_id: string;
        started_at: Date;
        submitted_at: Date | null;
      }>(
        `SELECT quiz_id, started_at, submitted_at
         FROM offer.quiz_attempts
         WHERE id = $1 AND collaborator_id = $2
         FOR UPDATE`,
        [attemptId, collaboratorId],
      );
      const row = attempt.rows[0];
      if (!row) throw new QuizNotFoundError();
      if (row.submitted_at) throw new QuizAlreadySubmittedError();

      const duration = await client.query<{ seconds: number }>(
        'SELECT COALESCE(sum(duration_seconds), 0)::int AS seconds FROM offer.questions WHERE quiz_id = $1',
        [row.quiz_id],
      );
      if (
        Date.now() >=
        row.started_at.getTime() + duration.rows[0].seconds * 1000
      ) {
        await client.query('COMMIT');
        return 'expired';
      }

      const current = await client.query<{ id: string }>(
        `SELECT q.id
         FROM offer.questions q
         WHERE q.quiz_id = $1
           AND NOT EXISTS (
             SELECT 1
             FROM offer.attempt_answers aa
             JOIN offer.options o ON o.id = aa.option_id
             WHERE aa.quiz_attempt_id = $2 AND o.question_id = q.id
           )
         ORDER BY q.created_at, q.id
         LIMIT 1`,
        [row.quiz_id, attemptId],
      );
      if (current.rows[0]?.id !== questionId) throw new QuizOrderError();

      const option = await client.query(
        'SELECT 1 FROM offer.options WHERE id = $1 AND question_id = $2',
        [optionId, questionId],
      );
      if (!option.rowCount) throw new QuizOptionError();

      await client.query(
        `INSERT INTO offer.attempt_answers (quiz_attempt_id, option_id)
         VALUES ($1, $2)`,
        [attemptId, optionId],
      );
      await client.query('COMMIT');
      return 'saved';
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async submitAttempt(
    attemptId: string,
    collaboratorId: string,
  ): Promise<QuizAttemptResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const attempt = await client.query<{
        quiz_id: string;
        submitted_at: Date | null;
      }>(
        `SELECT quiz_id, submitted_at
         FROM offer.quiz_attempts
         WHERE id = $1 AND collaborator_id = $2
         FOR UPDATE`,
        [attemptId, collaboratorId],
      );
      const row = attempt.rows[0];
      if (!row) throw new QuizNotFoundError();
      if (row.submitted_at) throw new QuizAlreadySubmittedError();

      const [totals, correct] = await Promise.all([
        client.query<{ count: number }>(
          'SELECT count(*)::int AS count FROM offer.questions WHERE quiz_id = $1',
          [row.quiz_id],
        ),
        client.query<{ count: number }>(
          `SELECT count(DISTINCT o.question_id)::int AS count
           FROM offer.attempt_answers aa
           JOIN offer.options o ON o.id = aa.option_id
           JOIN offer.questions q ON q.id = o.question_id
           WHERE aa.quiz_attempt_id = $1 AND q.quiz_id = $2 AND o.is_correct`,
          [attemptId, row.quiz_id],
        ),
      ]);
      const totalQuestions = totals.rows[0].count;
      const score =
        totalQuestions === 0
          ? 0
          : Math.round((correct.rows[0].count / totalQuestions) * 100);
      const updated = await client.query<{ submitted_at: Date }>(
        `UPDATE offer.quiz_attempts
         SET submitted_at = now(), score = $2
         WHERE id = $1
         RETURNING submitted_at`,
        [attemptId, score],
      );
      await client.query('COMMIT');
      return {
        id: attemptId,
        submittedAt: updated.rows[0].submitted_at,
        score,
        totalQuestions,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listSkillsByIds(skillIds: string[]): Promise<number> {
    const result = await this.pool.query(
      'SELECT id FROM offer.skills WHERE id = ANY($1::uuid[])',
      [skillIds],
    );
    return result.rowCount ?? 0;
  }

  private async fetchQuestions(
    quizId: string,
    includeCorrect: boolean,
    attemptId?: string,
  ): Promise<Array<QuizQuestionRecord & { answerOptionId: string | null }>> {
    const result = await this.pool.query<{
      question_id: string;
      statement: string;
      duration_seconds: number;
      option_id: string | null;
      title: string | null;
      is_correct: boolean | null;
      answer_option_id: string | null;
    }>(
      `SELECT q.id AS question_id, q.statement, q.duration_seconds,
              o.id AS option_id, o.title, o.is_correct,
              selected.option_id AS answer_option_id
       FROM offer.questions q
       LEFT JOIN offer.options o ON o.question_id = q.id
       LEFT JOIN offer.attempt_answers selected
         ON selected.quiz_attempt_id = $2
        AND selected.option_id = o.id
       WHERE q.quiz_id = $1
       ORDER BY q.created_at, q.id, o.created_at, o.id`,
      [quizId, attemptId ?? null],
    );
    const questions = new Map<
      string,
      QuizQuestionRecord & { answerOptionId: string | null }
    >();
    for (const row of result.rows) {
      let question = questions.get(row.question_id);
      if (!question) {
        question = {
          id: row.question_id,
          statement: row.statement,
          durationSeconds: row.duration_seconds,
          options: [],
          answerOptionId: null,
        };
        questions.set(row.question_id, question);
      }
      if (row.option_id && row.title !== null) {
        question.options.push({
          id: row.option_id,
          title: row.title,
          ...(includeCorrect ? { isCorrect: row.is_correct ?? false } : {}),
        });
        if (row.answer_option_id) {
          question.answerOptionId = row.answer_option_id;
        }
      }
    }
    return [...questions.values()];
  }
}

async function insertQuestions(
  client: PoolClient,
  quizId: string,
  questions: QuizQuestionInputDto[],
): Promise<QuizQuestionRecord[]> {
  const result: QuizQuestionRecord[] = [];
  for (const question of questions) {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO offer.questions (statement, duration_seconds, quiz_id)
       VALUES ($1, $2, $3) RETURNING id`,
      [question.statement, question.durationSeconds ?? 60, quizId],
    );
    const questionId = inserted.rows[0].id;
    const options: QuizOptionRecord[] = [];
    for (const option of question.options) {
      const created = await client.query<{ id: string }>(
        `INSERT INTO offer.options (title, is_correct, question_id)
         VALUES ($1, $2, $3) RETURNING id`,
        [option.title, option.isCorrect, questionId],
      );
      options.push({
        id: created.rows[0].id,
        title: option.title,
        isCorrect: option.isCorrect,
      });
    }
    result.push({
      id: questionId,
      statement: question.statement,
      durationSeconds: question.durationSeconds ?? 60,
      options,
    });
  }
  return result;
}

function assertTaskOpen(status: string, deadline: Date): void {
  if (
    !['published', 'selecting'].includes(status) ||
    deadline.getTime() < Date.now()
  ) {
    throw new QuizTaskClosedError();
  }
}

export class QuizLockedError extends Error {}
export class QuizNotFoundError extends Error {}
export class QuizAlreadySubmittedError extends Error {}
export class QuizTaskClosedError extends Error {}
export class QuizOrderError extends Error {}
export class QuizOptionError extends Error {}
export class RetestUnavailableError extends Error {}
