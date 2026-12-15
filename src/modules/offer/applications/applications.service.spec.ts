import { ErrorCode } from '../../../common/errors/error-codes';
import { ApplicationsService } from './applications.service';
import {
  ApplicationDeadlineError,
  ApplicationTaskClosedError,
  SelfApplicationError,
  TaskFullError,
} from './applications.repository';
import type { ApplicationsRepository } from './applications.repository';
import type { ProfilesService } from '../../identity/profiles/profiles.service';
import type { OfferRepository } from '../offer.repository';
import type { PublicUser } from '../../identity/auth/types/registration';

const collaborator: PublicUser = {
  id: 'collaborator-1',
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  phoneNumber: '+2290197123456',
  profession: 'Developer',
  role: 'both',
};

const delegator: PublicUser = {
  ...collaborator,
  id: 'delegator-1',
  role: 'delegator',
};

describe('US-17/US-18/US-22 ApplicationsService', () => {
  let service: ApplicationsService;
  let repository: Record<string, jest.Mock>;
  let profiles: { isProfileComplete: jest.Mock };
  let offers: { getTaskOwner: jest.Mock };

  beforeEach(() => {
    repository = {
      createApplication: jest.fn().mockResolvedValue({
        kind: 'created',
        application: { taskId: 'task-1', status: 'sent' },
      }),
      getApplication: jest.fn(),
      listMyApplications: jest.fn(),
      withdraw: jest.fn(),
      listCandidates: jest.fn().mockResolvedValue([]),
      accept: jest.fn().mockResolvedValue('accepted'),
      reject: jest.fn().mockResolvedValue('rejected'),
      respond: jest.fn().mockResolvedValue('accepted'),
    };
    profiles = { isProfileComplete: jest.fn().mockResolvedValue(true) };
    offers = {
      getTaskOwner: jest.fn().mockResolvedValue({
        taskId: 'task-1',
        delegatorId: delegator.id,
        status: 'published',
      }),
    };
    service = new ApplicationsService(
      repository as unknown as ApplicationsRepository,
      offers as unknown as OfferRepository,
      profiles as unknown as ProfilesService,
    );
  });

  it('Given an incomplete profile, When applying, Then candidacy is blocked', async () => {
    profiles.isProfileComplete.mockResolvedValue(false);

    const application = service.apply(collaborator, 'task-1');

    await expect(application).rejects.toMatchObject({
      code: ErrorCode.PROFILE_INCOMPLETE,
    });
  });

  it('Given a task quiz not yet submitted, When applying, Then quiz details are returned in the conflict', async () => {
    repository.createApplication.mockResolvedValue({
      kind: 'quiz-required',
      quizId: 'quiz-1',
      questionCount: 5,
    });

    const application = service.apply(collaborator, 'task-1');

    await expect(application).rejects.toMatchObject({
      code: ErrorCode.QUIZ_REQUIRED,
      details: { quizId: 'quiz-1', questionCount: 5 },
    });
  });

  it('Given a valid candidate profile, When applying without a quiz gate, Then the application is returned', async () => {
    const message = ' Interested ';

    const application = service.apply(collaborator, 'task-1', message);

    await expect(application).resolves.toMatchObject({ status: 'sent' });
  });

  it('Given a self-application, When applying, Then the request is forbidden', async () => {
    repository.createApplication.mockRejectedValue(new SelfApplicationError());

    const application = service.apply(collaborator, 'task-1');

    await expect(application).rejects.toMatchObject({
      code: ErrorCode.SELF_APPLICATION,
    });
  });

  it('Given no remaining places, When accepting, Then the task-full conflict is returned', async () => {
    repository.accept.mockResolvedValue('full');

    const acceptance = service.accept(
      delegator,
      'task-1',
      collaborator.id,
      100,
    );

    await expect(acceptance).rejects.toMatchObject({
      code: ErrorCode.TASK_FULL,
    });
  });

  it('Given a positive agreed amount, When accepting, Then the candidate is selected', async () => {
    const agreedAmount = 100;

    const acceptance = service.accept(
      delegator,
      'task-1',
      collaborator.id,
      agreedAmount,
    );

    await expect(acceptance).resolves.toEqual({ status: 'selected' });
  });

  it('Given an invalid agreed amount, When accepting, Then validation fails', async () => {
    const agreedAmount = 0;

    const acceptance = service.accept(
      delegator,
      'task-1',
      collaborator.id,
      agreedAmount,
    );

    await expect(acceptance).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
    });
  });

  it('Given an expired selection, When responding, Then the response is rejected', async () => {
    repository.respond.mockResolvedValue('expired');

    const response = service.respond(collaborator, 'task-1', 'decline');

    await expect(response).rejects.toMatchObject({
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given a collaborator, When listing applications, Then the repository result is returned', async () => {
    const applications = [{ taskId: 'task-1', status: 'sent' }];
    repository.listMyApplications.mockResolvedValue(applications);

    await service.listMyApplications(collaborator);

    expect(repository.listMyApplications).toHaveBeenCalledWith(collaborator.id);
  });

  it('Given a complete profile and motivation text, When applying, Then the trimmed motivation is persisted', async () => {
    const application = { taskId: 'task-1', status: 'sent' };
    repository.createApplication.mockResolvedValue({
      kind: 'created',
      application,
    });

    await service.apply(collaborator, 'task-1', '  Interested  ');

    expect(repository.createApplication).toHaveBeenCalledWith(
      'task-1',
      collaborator.id,
      'Interested',
    );
  });

  it('Given an absent application result, When applying, Then not found is returned', async () => {
    repository.createApplication.mockResolvedValue(null);

    const application = service.apply(collaborator, 'task-1');

    await expect(application).rejects.toMatchObject({
      status: 404,
      message: 'Task not found',
    });
  });

  it('Given a full task error, When applying, Then the task-full conflict is mapped', async () => {
    repository.createApplication.mockRejectedValue(new TaskFullError());

    const application = service.apply(collaborator, 'task-1');

    await expect(application).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.TASK_FULL,
    });
  });

  it('Given a passed application deadline, When applying, Then the deadline conflict is mapped', async () => {
    repository.createApplication.mockRejectedValue(
      new ApplicationDeadlineError(),
    );

    const application = service.apply(collaborator, 'task-1');

    await expect(application).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.DEADLINE_PASSED,
    });
  });

  it('Given a closed task, When applying, Then the closed-task conflict is mapped', async () => {
    repository.createApplication.mockRejectedValue(
      new ApplicationTaskClosedError(),
    );

    const application = service.apply(collaborator, 'task-1');

    await expect(application).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.TASK_NOT_PUBLISHED,
    });
  });

  it('Given an existing application, When applying again, Then the duplicate conflict is mapped', async () => {
    repository.createApplication.mockRejectedValue({ code: '23505' });

    const application = service.apply(collaborator, 'task-1');

    await expect(application).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.APPLICATION_ALREADY_EXISTS,
    });
  });

  it('Given a non-error repository rejection, When applying, Then a standard error is returned', async () => {
    repository.createApplication.mockRejectedValue('unexpected');

    const application = service.apply(collaborator, 'task-1');

    await expect(application).rejects.toThrow('Unexpected application failure');
  });

  it('Given a sent application, When withdrawing it, Then withdrawal succeeds', async () => {
    repository.withdraw.mockResolvedValue(true);

    const withdrawal = service.withdraw(collaborator, 'task-1');

    await expect(withdrawal).resolves.toBeUndefined();
  });

  it('Given no application exists, When withdrawing it, Then not found is returned', async () => {
    repository.withdraw.mockResolvedValue(false);
    repository.getApplication.mockResolvedValue(null);

    const withdrawal = service.withdraw(collaborator, 'missing');

    await expect(withdrawal).rejects.toMatchObject({
      status: 404,
      message: 'Application not found',
    });
  });

  it('Given an application that cannot be withdrawn, When withdrawing it, Then invalid status is returned', async () => {
    repository.withdraw.mockResolvedValue(false);
    repository.getApplication.mockResolvedValue({ status: 'accepted' });

    const withdrawal = service.withdraw(collaborator, 'task-1');

    await expect(withdrawal).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given task candidates, When listing them, Then the rejected filter is forwarded', async () => {
    const candidates = [{ collaboratorId: collaborator.id }];
    repository.listCandidates.mockResolvedValue(candidates);

    await service.listCandidates(delegator, 'task-1', true);

    expect(repository.listCandidates).toHaveBeenCalledWith(
      'task-1',
      delegator.id,
      true,
    );
  });

  it('Given an inaccessible task, When listing candidates, Then task ownership is checked', async () => {
    repository.listCandidates.mockResolvedValue(null);
    offers.getTaskOwner.mockResolvedValue(null);

    const listing = service.listCandidates(delegator, 'missing', false);

    await expect(listing).rejects.toMatchObject({
      status: 404,
      message: 'Task not found',
    });
  });

  it('Given an application that no longer exists, When accepting it, Then not found is returned', async () => {
    repository.accept.mockResolvedValue('not-found');
    offers.getTaskOwner.mockResolvedValue({
      taskId: 'task-1',
      delegatorId: delegator.id,
      status: 'published',
    });

    const acceptance = service.accept(
      delegator,
      'task-1',
      collaborator.id,
      100,
    );

    await expect(acceptance).rejects.toMatchObject({
      status: 404,
      message: 'Application not found',
    });
  });

  it('Given an application in a terminal state, When accepting it, Then invalid status is returned', async () => {
    repository.accept.mockResolvedValue('invalid');

    const acceptance = service.accept(
      delegator,
      'task-1',
      collaborator.id,
      100,
    );

    await expect(acceptance).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given a rejected application request, When rejecting it, Then the reason is normalized', async () => {
    repository.reject.mockResolvedValue('rejected');

    await service.reject(delegator, 'task-1', collaborator.id, '  Not a fit  ');

    expect(repository.reject).toHaveBeenCalledWith(
      'task-1',
      collaborator.id,
      delegator.id,
      'Not a fit',
    );
  });

  it('Given an application that cannot be rejected, When rejecting it, Then invalid status is returned', async () => {
    repository.reject.mockResolvedValue('invalid');

    const rejection = service.reject(delegator, 'task-1', collaborator.id);

    await expect(rejection).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given an accepted response, When responding, Then the accepted status is returned', async () => {
    repository.respond.mockResolvedValue('accepted');

    const result = await service.respond(collaborator, 'task-1', 'accept');

    expect(result).toEqual({ status: 'accepted' });
  });

  it('Given a missing response target, When responding, Then not found is returned', async () => {
    repository.respond.mockResolvedValue('not-found');

    const response = service.respond(collaborator, 'task-1', 'accept');

    await expect(response).rejects.toMatchObject({
      status: 404,
      message: 'Application not found',
    });
  });

  it('Given an application in an unsupported state, When responding, Then invalid status is returned', async () => {
    repository.respond.mockResolvedValue('invalid');

    const response = service.respond(collaborator, 'task-1', 'accept');

    await expect(response).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given a candidate in the task list, When reading that candidate, Then the matching record is returned', async () => {
    const candidate = { collaboratorId: collaborator.id };
    repository.listCandidates.mockResolvedValue([candidate]);

    const result = await service.getCandidate(
      delegator,
      'task-1',
      collaborator.id,
    );

    expect(result).toBe(candidate);
  });

  it('Given a candidate absent from the task list, When reading that candidate, Then not found is returned', async () => {
    repository.listCandidates.mockResolvedValue([]);

    const result = service.getCandidate(delegator, 'task-1', 'missing');

    await expect(result).rejects.toMatchObject({
      status: 404,
      message: 'Application not found',
    });
  });
});
