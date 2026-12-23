import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../../database/database.constants';

export type FileRecord = {
  id: string;
  name: string;
  type: string;
  size: number;
  path: string;
  taskId: string | null;
  createdAt: Date;
};

export type TaskOwnerRecord = {
  taskId: string;
  offerId: string;
  delegatorId: string;
  status: string;
};

export type FileOwnerRecord = {
  fileId: string;
  taskId: string;
  delegatorId: string;
};

@Injectable()
export class FilesRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async create(input: {
    name: string;
    type: string;
    size: number;
    path: string;
    taskId: string;
  }): Promise<FileRecord> {
    const r = await this.pool.query<FileRecord>(
      `INSERT INTO offer.files (name, type, size, path, task_id)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING id, name, type, size, path, task_id AS "taskId", created_at AS "createdAt"`,
      [input.name, input.type, input.size, input.path, input.taskId],
    );
    return r.rows[0];
  }

  async listByTask(taskId: string): Promise<FileRecord[]> {
    const r = await this.pool.query<FileRecord>(
      `SELECT id, name, type, size, path, task_id AS "taskId", created_at AS "createdAt"
       FROM offer.files WHERE task_id = $1 ORDER BY created_at DESC, id`,
      [taskId],
    );
    return r.rows;
  }

  async getById(id: string): Promise<FileRecord | null> {
    const r = await this.pool.query<FileRecord>(
      `SELECT id, name, type, size, path, task_id AS "taskId", created_at AS "createdAt"
       FROM offer.files WHERE id = $1`,
      [id],
    );
    return r.rows[0] ?? null;
  }

  async deleteById(id: string): Promise<FileRecord | null> {
    const r = await this.pool.query<FileRecord>(
      `DELETE FROM offer.files WHERE id = $1
       RETURNING id, name, type, size, path, task_id AS "taskId", created_at AS "createdAt"`,
      [id],
    );
    return r.rows[0] ?? null;
  }

  async getTaskOwner(taskId: string): Promise<TaskOwnerRecord | null> {
    const r = await this.pool.query<TaskOwnerRecord>(
      `SELECT t.id AS "taskId", t.offer_id AS "offerId", o.delegator_id AS "delegatorId", t.status
       FROM offer.tasks t JOIN offer.offers o ON o.id = t.offer_id
       WHERE t.id = $1`,
      [taskId],
    );
    return r.rows[0] ?? null;
  }

  async getFileOwner(fileId: string): Promise<FileOwnerRecord | null> {
    const r = await this.pool.query<FileOwnerRecord>(
      `SELECT f.id AS "fileId", f.task_id AS "taskId", o.delegator_id AS "delegatorId"
       FROM offer.files f
       JOIN offer.tasks t ON t.id = f.task_id
       JOIN offer.offers o ON o.id = t.offer_id
       WHERE f.id = $1`,
      [fileId],
    );
    return r.rows[0] ?? null;
  }
}
