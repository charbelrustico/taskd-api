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
});
