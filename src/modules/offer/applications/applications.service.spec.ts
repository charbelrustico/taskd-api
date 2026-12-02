import { ErrorCode } from '../../../common/errors/error-codes';
import { ApplicationsService } from './applications.service';
import { SelfApplicationError } from './applications.repository';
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

    await expect(service.apply(collaborator, 'task-1')).rejects.toMatchObject({
      code: ErrorCode.PROFILE_INCOMPLETE,
    });
  });

  it('Given a task quiz not yet submitted, When applying, Then quiz details are returned in the conflict', async () => {
    repository.createApplication.mockResolvedValue({
      kind: 'quiz-required',
      quizId: 'quiz-1',
      questionCount: 5,
    });

    await expect(service.apply(collaborator, 'task-1')).rejects.toMatchObject({
      code: ErrorCode.QUIZ_REQUIRED,
      details: { quizId: 'quiz-1', questionCount: 5 },
    });
  });

  it('Given a valid candidate profile, When applying without a quiz gate, Then the application is returned', async () => {
    await expect(
      service.apply(collaborator, 'task-1', ' Interested '),
    ).resolves.toMatchObject({ status: 'sent' });
  });

  it('Given a self-application, When applying, Then the request is forbidden', async () => {
    repository.createApplication.mockRejectedValue(new SelfApplicationError());

    await expect(service.apply(collaborator, 'task-1')).rejects.toMatchObject({
      code: ErrorCode.SELF_APPLICATION,
    });
  });

  it('Given no remaining places, When accepting, Then the task-full conflict is returned', async () => {
    repository.accept.mockResolvedValue('full');

    await expect(
      service.accept(delegator, 'task-1', collaborator.id, 100),
    ).rejects.toMatchObject({ code: ErrorCode.TASK_FULL });
  });

  it('Given a positive agreed amount, When accepting, Then the candidate is selected', async () => {
    await expect(
      service.accept(delegator, 'task-1', collaborator.id, 100),
    ).resolves.toEqual({ status: 'selected' });
  });

  it('Given an invalid agreed amount, When accepting, Then validation fails', async () => {
    await expect(
      service.accept(delegator, 'task-1', collaborator.id, 0),
    ).rejects.toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
  });

  it('Given an expired selection, When responding, Then the response is rejected', async () => {
    repository.respond.mockResolvedValue('expired');

    await expect(
      service.respond(collaborator, 'task-1', 'decline'),
    ).rejects.toMatchObject({ code: ErrorCode.INVALID_STATUS });
  });
});
