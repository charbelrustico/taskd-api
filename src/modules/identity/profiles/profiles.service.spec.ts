import { ErrorCode } from '../../../common/errors/error-codes';
import { ProfilesService } from './profiles.service';
import type { ProfilesRepository } from './profiles.repository';
import type { PublicUser } from '../auth/types/registration';

const user: PublicUser = {
  id: 'user-1',
  lastName: 'Doe',
  firstName: 'Jane',
  email: 'jane@example.com',
  phoneNumber: '+2290197123456',
  profession: 'Developer',
  role: 'collaborator',
};

describe('US-07/US-08 ProfilesService', () => {
  let service: ProfilesService;
  let repository: {
    listJobProfiles: jest.Mock;
    createJobProfile: jest.Mock;
    updateJobProfile: jest.Mock;
    deleteJobProfile: jest.Mock;
    getCv: jest.Mock;
    upsertCv: jest.Mock;
    createExperience: jest.Mock;
    findExperience: jest.Mock;
    updateExperience: jest.Mock;
    deleteExperience: jest.Mock;
    replaceCvSkills: jest.Mock;
    isProfileComplete: jest.Mock;
    getPublicProfile: jest.Mock;
  };

  beforeEach(() => {
    repository = {
      listJobProfiles: jest.fn().mockResolvedValue([]),
      createJobProfile: jest.fn().mockResolvedValue({
        id: 'profile-1',
        title: 'Developer',
        rank: 1,
      }),
      updateJobProfile: jest.fn(),
      deleteJobProfile: jest.fn(),
      getCv: jest.fn(),
      upsertCv: jest.fn(),
      createExperience: jest.fn(),
      findExperience: jest.fn(),
      updateExperience: jest.fn(),
      deleteExperience: jest.fn(),
      replaceCvSkills: jest.fn(),
      isProfileComplete: jest.fn(),
      getPublicProfile: jest.fn(),
    };
    service = new ProfilesService(repository as unknown as ProfilesRepository);
  });

  it('Given a new job title, When creating a profile, Then whitespace is normalized', async () => {
    await service.createJobProfile(user.id, '  Developer  ');

    expect(repository.createJobProfile).toHaveBeenCalledWith(
      user.id,
      'Developer',
    );
  });

  it('Given five existing profiles, When adding another, Then the maximum is enforced', async () => {
    repository.listJobProfiles.mockResolvedValue(
      Array.from({ length: 5 }, (_, index) => ({
        id: `profile-${index}`,
        title: `Title ${index}`,
      })),
    );

    await expect(
      service.createJobProfile(user.id, 'Another'),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('Given a profile with the same title ignoring case, When adding it, Then a conflict is returned', async () => {
    repository.listJobProfiles.mockResolvedValue([
      { id: 'profile-1', title: 'Developer' },
    ]);

    await expect(
      service.createJobProfile(user.id, ' developer '),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('Given an experience ending before it starts, When creating it, Then validation fails', async () => {
    await expect(
      service.createExperience(user.id, {
        name: 'Project',
        startDate: '2024-06-01',
        endDate: '2024-05-01',
      }),
    ).rejects.toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
  });

  it('Given an experience starting in the future, When creating it, Then validation fails', async () => {
    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    await expect(
      service.createExperience(user.id, {
        name: 'Future project',
        startDate: tomorrow,
      }),
    ).rejects.toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
  });

  it('Given repeated CV skill identifiers, When replacing skills, Then duplicates are rejected', async () => {
    await expect(
      service.replaceCvSkills(user.id, [
        { skillId: '00000000-0000-4000-8000-000000000001' },
        { skillId: '00000000-0000-4000-8000-000000000001' },
      ]),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('Given an incomplete profile, When checking candidacy readiness, Then the repository rule is returned', async () => {
    repository.isProfileComplete.mockResolvedValue(false);

    await expect(service.isProfileComplete(user.id)).resolves.toBe(false);
  });
});
