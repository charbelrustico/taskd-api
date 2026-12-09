import { ErrorCode } from '../../common/errors/error-codes';
import { OfferService } from './offer.service';
import {
  BudgetRangeError,
  MissingTaskSkillError,
  TaskLimitError,
  TaskNameConflictError,
  TaskStateError,
} from './offer.repository';
import type { OfferRepository } from './offer.repository';
import type { PublicUser } from '../identity/auth/types/registration';

const delegator: PublicUser = {
  id: 'delegator-1',
  firstName: 'Alex',
  lastName: 'Doe',
  email: 'alex@example.com',
  phoneNumber: '+2290197123456',
  profession: 'Manager',
  role: 'both',
};

describe('US-10/US-11 OfferService', () => {
  let service: OfferService;
  let repository: Record<string, jest.Mock>;

  beforeEach(() => {
    repository = {
      createOffer: jest.fn().mockResolvedValue({ id: 'offer-1' }),
      listMyOffers: jest.fn(),
      getOffer: jest.fn(),
      getOfferOwner: jest.fn().mockResolvedValue({
        id: 'offer-1',
        delegatorId: delegator.id,
      }),
      updateOffer: jest.fn(),
      deleteOffer: jest.fn(),
      publishOffer: jest.fn(),
      createTask: jest.fn(),
      listTasks: jest.fn(),
      getTask: jest.fn(),
      getTaskOwner: jest.fn().mockResolvedValue({
        taskId: 'task-1',
        delegatorId: delegator.id,
        status: 'draft',
      }),
      updateTask: jest.fn(),
      deleteTask: jest.fn(),
      publishTask: jest.fn(),
      replaceTaskSkills: jest.fn(),
      listSkills: jest.fn(),
      listOpenTasks: jest.fn(),
    };
    service = new OfferService(repository as unknown as OfferRepository);
  });

  it('Given a valid offer budget, When creating an offer, Then the delegator is passed to the repository', async () => {
    const input = {
      name: 'Project Alpha',
      minBudget: 10,
      maxBudget: 20,
      currency: 'XOF',
    };

    await service.createOffer(delegator, input);

    expect(repository.createOffer).toHaveBeenCalledWith(
      delegator.id,
      expect.objectContaining({ minBudget: 10, maxBudget: 20 }),
    );
  });

  it('Given an invalid offer budget range, When creating an offer, Then validation fails', async () => {
    const input = {
      name: 'Project Alpha',
      minBudget: 20,
      maxBudget: 20,
      currency: 'XOF',
    };

    const creation = service.createOffer(delegator, input);

    await expect(creation).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
    });
  });

  it('Given ten tasks already in an offer, When adding another, Then the limit is reported', async () => {
    repository.createTask.mockRejectedValue(new TaskLimitError());
    const input = {
      name: 'New task',
      description: 'This description is long enough to satisfy the field rule.',
      deadline: '2030-01-01T00:00:00.000Z',
      minBudget: 10,
      maxBudget: 20,
      requiredLevel: 'intermediate',
      placesCount: 1,
    };

    const creation = service.createTask(delegator, 'offer-1', input);

    await expect(creation).rejects.toMatchObject({
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given a normalized duplicate task name, When creating a task, Then a conflict is returned', async () => {
    repository.createTask.mockRejectedValue(new TaskNameConflictError());
    const input = {
      name: 'New task',
      description: 'This description is long enough to satisfy the field rule.',
      deadline: '2030-01-01T00:00:00.000Z',
      minBudget: 10,
      maxBudget: 20,
      requiredLevel: 'intermediate',
      placesCount: 1,
    };

    const creation = service.createTask(delegator, 'offer-1', input);

    await expect(creation).rejects.toMatchObject({ code: ErrorCode.CONFLICT });
  });

  it('Given an offer without a complete task, When publishing, Then publication is rejected', async () => {
    repository.publishOffer.mockResolvedValue({
      publishedTaskCount: 0,
      overBudget: false,
    });

    const publication = service.publishOffer(delegator, 'offer-1');

    await expect(publication).rejects.toMatchObject({
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given a draft task, When publishing succeeds, Then its task record is returned', async () => {
    const task = { id: 'task-1', status: 'published' };
    repository.publishTask.mockResolvedValue(task);

    const publication = service.publishTask(delegator, 'task-1');

    await expect(publication).resolves.toBe(task);
  });

  it('Given a published task, When editing it, Then the state conflict is mapped', async () => {
    repository.updateTask.mockRejectedValue(new TaskStateError());

    const update = service.updateTask(delegator, 'task-1', {
      name: 'Changed task',
    });

    await expect(update).rejects.toMatchObject({
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given duplicate skill identifiers, When replacing task skills, Then the request is rejected', async () => {
    const id = '00000000-0000-4000-8000-000000000001';

    const replacement = service.replaceTaskSkills(delegator, 'task-1', [
      id,
      id,
    ]);

    await expect(replacement).rejects.toMatchObject({ status: 409 });
  });

  it('Given an unknown skill identifier, When replacing task skills, Then not found is returned', async () => {
    repository.replaceTaskSkills.mockRejectedValue(new MissingTaskSkillError());

    const replacement = service.replaceTaskSkills(delegator, 'task-1', [
      '00000000-0000-4000-8000-000000000001',
    ]);

    await expect(replacement).rejects.toMatchObject({ status: 404 });
  });

  it('Given a budget conflict from persistence, When updating an offer, Then a validation error is returned', async () => {
    repository.updateOffer.mockRejectedValue(new BudgetRangeError());

    const update = service.updateOffer(delegator, 'offer-1', { maxBudget: 1 });

    await expect(update).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
    });
  });

  it('Given an owner and page options, When listing offers, Then the repository receives the query', async () => {
    const offers = [{ id: 'offer-1' }];
    repository.listMyOffers.mockResolvedValue(offers);

    await service.listMyOffers(delegator, 2, 10, 'design');

    expect(repository.listMyOffers).toHaveBeenCalledWith(
      delegator.id,
      2,
      10,
      'design',
    );
  });

  it('Given an offer visible to a collaborator, When reading it, Then collaborator visibility is requested', async () => {
    const offer = { id: 'offer-1' };
    const collaborator = { ...delegator, role: 'collaborator' as const };
    repository.getOffer.mockResolvedValue(offer);

    await service.getOffer(collaborator, offer.id);

    expect(repository.getOffer).toHaveBeenCalledWith(
      offer.id,
      collaborator.id,
      true,
    );
  });

  it('Given a missing offer, When reading it, Then not found is returned', async () => {
    repository.getOffer.mockResolvedValue(null);

    const result = service.getOffer(delegator, 'missing');

    await expect(result).rejects.toMatchObject({
      status: 404,
      message: 'Offer not found',
    });
  });

  it('Given a valid offer update, When updating the offer, Then the repository result is returned', async () => {
    const updated = { id: 'offer-1', name: 'Updated' };
    repository.updateOffer.mockResolvedValue(updated);

    const result = await service.updateOffer(delegator, 'offer-1', {
      name: 'Updated',
    });

    expect(result).toBe(updated);
  });

  it('Given an invalid budget range, When updating an offer, Then validation fails before persistence', async () => {
    const updateFields = {
      minBudget: 20,
      maxBudget: 20,
    };

    const update = service.updateOffer(delegator, 'offer-1', updateFields);

    await expect(update).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      fieldErrors: { minBudget: { code: 'MIN' } },
    });
  });

  it('Given a missing offer after update, When updating it, Then not found is returned', async () => {
    repository.updateOffer.mockResolvedValue(null);
    repository.getOfferOwner.mockResolvedValue(null);

    const update = service.updateOffer(delegator, 'missing', {
      name: 'Changed',
    });

    await expect(update).rejects.toMatchObject({
      status: 404,
      message: 'Offer not found',
    });
  });

  it('Given an existing draft offer, When deleting it, Then deletion succeeds', async () => {
    repository.deleteOffer.mockResolvedValue(true);

    const deletion = service.deleteOffer(delegator, 'offer-1');

    await expect(deletion).resolves.toBeUndefined();
  });

  it('Given an unknown offer, When deleting it, Then not found is returned', async () => {
    repository.deleteOffer.mockResolvedValue(false);
    repository.getOfferOwner.mockResolvedValue(null);

    const deletion = service.deleteOffer(delegator, 'missing');

    await expect(deletion).rejects.toMatchObject({
      status: 404,
      message: 'Offer not found',
    });
  });

  it('Given another user owns the offer, When deleting it, Then ownership is enforced', async () => {
    repository.deleteOffer.mockResolvedValue(false);
    repository.getOfferOwner.mockResolvedValue({
      id: 'offer-1',
      delegatorId: 'another-user',
    });

    const deletion = service.deleteOffer(delegator, 'offer-1');

    await expect(deletion).rejects.toMatchObject({
      status: 403,
      code: ErrorCode.NOT_OWNER,
    });
  });

  it('Given an offer that cannot be deleted, When deleting it, Then invalid status is returned', async () => {
    repository.deleteOffer.mockResolvedValue(false);
    repository.getOfferOwner.mockResolvedValue({
      id: 'offer-1',
      delegatorId: delegator.id,
    });

    const deletion = service.deleteOffer(delegator, 'offer-1');

    await expect(deletion).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given an offer with published tasks, When publishing it, Then the result is returned', async () => {
    const result = { publishedTaskCount: 1, overBudget: false };
    repository.publishOffer.mockResolvedValue(result);

    const publication = await service.publishOffer(delegator, 'offer-1');

    expect(publication).toBe(result);
  });

  it('Given an offer without complete tasks, When publishing it, Then invalid status is returned', async () => {
    repository.publishOffer.mockResolvedValue({
      publishedTaskCount: 0,
      overBudget: false,
    });

    const publication = service.publishOffer(delegator, 'offer-1');

    await expect(publication).rejects.toMatchObject({
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given a valid task definition, When creating a task, Then the repository result is returned', async () => {
    const task = { id: 'task-1' };
    repository.createTask.mockResolvedValue(task);

    const creation = await service.createTask(delegator, 'offer-1', {
      name: 'New task',
      description: 'This description is long enough to satisfy the field rule.',
      deadline: '2030-01-01T00:00:00.000Z',
      minBudget: 10,
      maxBudget: 20,
      requiredLevel: 'intermediate',
      placesCount: 1,
    });

    expect(creation).toBe(task);
  });

  it('Given an invalid task deadline, When creating a task, Then validation fails', async () => {
    const taskInput = {
      name: 'New task',
      description: 'This description is long enough to satisfy the field rule.',
      deadline: 'not-a-date',
      minBudget: 10,
      maxBudget: 20,
      requiredLevel: 'intermediate',
      placesCount: 1,
    };

    const creation = service.createTask(delegator, 'offer-1', taskInput);

    await expect(creation).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      fieldErrors: { deadline: { code: 'INVALID_VALUE' } },
    });
  });

  it('Given a missing offer owner, When listing its tasks, Then not found is returned', async () => {
    repository.getOfferOwner.mockResolvedValue(null);

    const listing = service.listTasks(delegator, 'missing');

    await expect(listing).rejects.toMatchObject({
      status: 404,
      message: 'Offer not found',
    });
  });

  it('Given an offer with tasks, When listing them, Then owner visibility is passed through', async () => {
    const tasks = [{ id: 'task-1' }];
    repository.getOfferOwner.mockResolvedValue({
      id: 'offer-1',
      delegatorId: delegator.id,
    });
    repository.listTasks.mockResolvedValue(tasks);

    await service.listTasks(delegator, 'offer-1');

    expect(repository.listTasks).toHaveBeenCalledWith(
      'offer-1',
      delegator.id,
      true,
    );
  });

  it('Given a missing task, When reading it, Then not found is returned', async () => {
    repository.getTask.mockResolvedValue(null);

    const result = service.getTask(delegator, 'missing');

    await expect(result).rejects.toMatchObject({
      status: 404,
      message: 'Task not found',
    });
  });

  it('Given a valid task update, When updating the task, Then the repository result is returned', async () => {
    const updated = { id: 'task-1', name: 'Changed' };
    repository.updateTask.mockResolvedValue(updated);

    const result = await service.updateTask(delegator, 'task-1', {
      name: 'Changed',
    });

    expect(result).toBe(updated);
  });

  it('Given an unknown task owner, When updating a missing task, Then not found is returned', async () => {
    repository.updateTask.mockResolvedValue(null);
    repository.getTaskOwner.mockResolvedValue(null);

    const update = service.updateTask(delegator, 'missing', {
      name: 'Changed',
    });

    await expect(update).rejects.toMatchObject({
      status: 404,
      message: 'Task not found',
    });
  });

  it('Given an existing task, When deleting it, Then deletion succeeds', async () => {
    repository.deleteTask.mockResolvedValue(true);

    const deletion = service.deleteTask(delegator, 'task-1');

    await expect(deletion).resolves.toBeUndefined();
  });

  it('Given another user owns a task, When deleting it, Then ownership is enforced', async () => {
    repository.deleteTask.mockResolvedValue(false);
    repository.getTaskOwner.mockResolvedValue({
      taskId: 'task-1',
      delegatorId: 'another-user',
    });

    const deletion = service.deleteTask(delegator, 'task-1');

    await expect(deletion).rejects.toMatchObject({
      status: 403,
      code: ErrorCode.NOT_OWNER,
    });
  });

  it('Given an incomplete task, When publishing it, Then invalid status is returned', async () => {
    repository.publishTask.mockResolvedValue(null);
    repository.getTaskOwner.mockResolvedValue({
      taskId: 'task-1',
      delegatorId: delegator.id,
    });

    const publication = service.publishTask(delegator, 'task-1');

    await expect(publication).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given valid task skills, When replacing them, Then the updated task is returned', async () => {
    const task = { id: 'task-1' };
    repository.replaceTaskSkills.mockResolvedValue(task);

    const result = await service.replaceTaskSkills(delegator, 'task-1', [
      'skill-1',
      'skill-2',
    ]);

    expect(result).toBe(task);
  });

  it('Given a skill that does not exist, When replacing task skills, Then not found is returned', async () => {
    repository.replaceTaskSkills.mockRejectedValue(new MissingTaskSkillError());

    const replacement = service.replaceTaskSkills(delegator, 'task-1', [
      'missing-skill',
    ]);

    await expect(replacement).rejects.toMatchObject({
      status: 404,
      message: 'Skill not found',
    });
  });

  it('Given a skill catalogue, When listing skills, Then the repository result is returned', async () => {
    const skills = [{ id: 'skill-1', name: 'Design' }];
    repository.listSkills.mockResolvedValue(skills);

    const result = await service.listSkills();

    expect(result).toBe(skills);
  });

  it('Given paging and skill filters, When listing open tasks, Then filters are forwarded', async () => {
    const result = { items: [{ id: 'task-1' }], total: 1 };
    repository.listOpenTasks.mockResolvedValue(result);

    await service.listOpenTasks(delegator, 2, 10, 'design', ['skill-1']);

    expect(repository.listOpenTasks).toHaveBeenCalledWith(
      delegator.id,
      2,
      10,
      'design',
      ['skill-1'],
    );
  });
});
