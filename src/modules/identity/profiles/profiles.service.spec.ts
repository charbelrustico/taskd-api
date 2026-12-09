import { ErrorCode } from '../../../common/errors/error-codes';
import { ProfilesService } from './profiles.service';
import { MissingSkillError, ProfileLimitError } from './profiles.repository';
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
    const title = '  Developer  ';

    await service.createJobProfile(user.id, title);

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

    const creation = service.createJobProfile(user.id, 'Another');

    await expect(creation).rejects.toMatchObject({ status: 409 });
  });

  it('Given a profile with the same title ignoring case, When adding it, Then a conflict is returned', async () => {
    repository.listJobProfiles.mockResolvedValue([
      { id: 'profile-1', title: 'Developer' },
    ]);

    const creation = service.createJobProfile(user.id, ' developer ');

    await expect(creation).rejects.toMatchObject({ status: 409 });
  });

  it('Given an experience ending before it starts, When creating it, Then validation fails', async () => {
    const experience = {
      name: 'Project',
      startDate: '2024-06-01',
      endDate: '2024-05-01',
    };

    const creation = service.createExperience(user.id, experience);

    await expect(creation).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
    });
  });

  it('Given an experience starting in the future, When creating it, Then validation fails', async () => {
    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const creation = service.createExperience(user.id, {
      name: 'Future project',
      startDate: tomorrow,
    });

    await expect(creation).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
    });
  });

  it('Given repeated CV skill identifiers, When replacing skills, Then duplicates are rejected', async () => {
    const skills = [
      { skillId: '00000000-0000-4000-8000-000000000001' },
      { skillId: '00000000-0000-4000-8000-000000000001' },
    ];

    const replacement = service.replaceCvSkills(user.id, skills);

    await expect(replacement).rejects.toMatchObject({ status: 409 });
  });

  it('Given an incomplete profile, When checking candidacy readiness, Then the repository rule is returned', async () => {
    repository.isProfileComplete.mockResolvedValue(false);

    const readiness = service.isProfileComplete(user.id);

    await expect(readiness).resolves.toBe(false);
  });

  it('Given a collaborator id, When listing job profiles, Then the repository result is returned', async () => {
    const profiles = [{ id: 'profile-1', title: 'Developer', rank: 1 }];
    repository.listJobProfiles.mockResolvedValue(profiles);

    const result = await service.listJobProfiles(user.id);

    expect(result).toBe(profiles);
  });

  it('Given a repository profile limit error, When creating a profile, Then a conflict is returned', async () => {
    repository.createJobProfile.mockRejectedValue(new ProfileLimitError());

    const creation = service.createJobProfile(user.id, 'Designer');

    await expect(creation).rejects.toMatchObject({
      status: 409,
      message: 'Maximum of five job profiles reached',
    });
  });

  it('Given a concurrent duplicate profile, When creating a profile, Then a conflict is returned', async () => {
    repository.createJobProfile.mockRejectedValue({ code: '23505' });

    const creation = service.createJobProfile(user.id, 'Designer');

    await expect(creation).rejects.toMatchObject({
      status: 409,
      message: 'Job profile already exists',
    });
  });

  it('Given an empty profile title, When updating a profile, Then validation fails', async () => {
    const title = '  ';

    const update = service.updateJobProfile(user.id, 'profile-1', title);

    await expect(update).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      fieldErrors: { title: { code: 'REQUIRED' } },
    });
  });

  it('Given an unknown profile id, When updating a profile, Then not found is returned', async () => {
    repository.listJobProfiles.mockResolvedValue([]);

    const update = service.updateJobProfile(user.id, 'missing', 'Designer');

    await expect(update).rejects.toMatchObject({
      status: 404,
      code: ErrorCode.RESOURCE_NOT_FOUND,
    });
  });

  it('Given another profile with the requested title, When updating a profile, Then a conflict is returned', async () => {
    repository.listJobProfiles.mockResolvedValue([
      { id: 'profile-1', title: 'Developer' },
      { id: 'profile-2', title: 'Designer' },
    ]);

    const update = service.updateJobProfile(user.id, 'profile-1', ' designer ');

    await expect(update).rejects.toMatchObject({
      status: 409,
      message: 'Job profile already exists',
    });
  });

  it('Given a concurrent duplicate title, When updating a profile, Then a conflict is returned', async () => {
    repository.listJobProfiles.mockResolvedValue([
      { id: 'profile-1', title: 'Developer' },
    ]);
    repository.updateJobProfile.mockRejectedValue({ code: '23505' });

    const update = service.updateJobProfile(user.id, 'profile-1', 'Designer');

    await expect(update).rejects.toMatchObject({
      status: 409,
      message: 'Job profile already exists',
    });
  });

  it('Given an update with a normalized title, When updating a profile, Then the repository receives the normalized value', async () => {
    const profile = { id: 'profile-1', title: 'Designer', rank: 1 };
    repository.listJobProfiles.mockResolvedValue([
      { id: 'profile-1', title: 'Developer' },
    ]);
    repository.updateJobProfile.mockResolvedValue(profile);

    await service.updateJobProfile(user.id, 'profile-1', ' Designer ');

    expect(repository.updateJobProfile).toHaveBeenCalledWith(
      user.id,
      'profile-1',
      'Designer',
    );
  });

  it('Given an update that affects no profile, When updating a profile, Then not found is returned', async () => {
    repository.listJobProfiles.mockResolvedValue([
      { id: 'profile-1', title: 'Developer' },
    ]);
    repository.updateJobProfile.mockResolvedValue(null);

    const update = service.updateJobProfile(user.id, 'profile-1', 'Designer');

    await expect(update).rejects.toMatchObject({
      status: 404,
      message: 'Resource not found',
    });
  });

  it('Given an existing profile, When deleting it, Then deletion succeeds', async () => {
    repository.deleteJobProfile.mockResolvedValue(true);

    const deletion = service.deleteJobProfile(user.id, 'profile-1');

    await expect(deletion).resolves.toBeUndefined();
  });

  it('Given a missing profile, When deleting it, Then not found is returned', async () => {
    repository.deleteJobProfile.mockResolvedValue(false);

    const deletion = service.deleteJobProfile(user.id, 'missing');

    await expect(deletion).rejects.toMatchObject({
      status: 404,
      code: ErrorCode.RESOURCE_NOT_FOUND,
    });
  });

  it('Given a collaborator id, When reading the CV, Then the repository result is returned', async () => {
    const cv = { id: 'cv-1' };
    repository.getCv.mockResolvedValue(cv);

    const result = await service.getCv(user.id);

    expect(result).toBe(cv);
  });

  it('Given CV details with surrounding whitespace, When saving the CV, Then normalized details are persisted', async () => {
    repository.upsertCv.mockResolvedValue({ id: 'cv-1' });

    await service.upsertCv(user.id, {
      function: ' Designer ',
      biography: '  About me  ',
    });

    expect(repository.upsertCv).toHaveBeenCalledWith(
      user.id,
      'Designer',
      'About me',
    );
  });

  it('Given a valid experience, When creating it, Then text fields are normalized', async () => {
    const experience = {
      id: 'experience-1',
      name: 'Project',
      startDate: '2020-01-01',
      endDate: null,
      activity: null,
    };
    repository.createExperience.mockResolvedValue(experience);

    await service.createExperience(user.id, {
      name: ' Project ',
      startDate: '2020-01-01',
      activity: '  ',
    });

    expect(repository.createExperience).toHaveBeenCalledWith(user.id, {
      name: 'Project',
      startDate: '2020-01-01',
      activity: null,
    });
  });

  it('Given no CV exists, When creating an experience, Then not found is returned', async () => {
    repository.createExperience.mockResolvedValue(null);

    const creation = service.createExperience(user.id, {
      name: 'Project',
      startDate: '2020-01-01',
    });

    await expect(creation).rejects.toMatchObject({
      status: 404,
      message: 'CV not found',
    });
  });

  it('Given an existing experience, When updating its details, Then fields are merged and normalized', async () => {
    const current = {
      id: 'experience-1',
      name: 'Old name',
      startDate: '2020-01-01',
      endDate: null,
      activity: 'Old activity',
    };
    const updated = { ...current, name: 'New name', activity: null };
    repository.findExperience.mockResolvedValue(current);
    repository.updateExperience.mockResolvedValue(updated);

    await service.updateExperience(user.id, current.id, {
      name: ' New name ',
      activity: '  ',
    });

    expect(repository.updateExperience).toHaveBeenCalledWith(
      user.id,
      current.id,
      updated,
    );
  });

  it('Given an unknown experience id, When updating an experience, Then not found is returned', async () => {
    repository.findExperience.mockResolvedValue(null);

    const update = service.updateExperience(user.id, 'missing', {
      name: 'Changed',
    });

    await expect(update).rejects.toMatchObject({
      status: 404,
      message: 'Experience not found',
    });
  });

  it('Given an update with no persisted experience, When updating an experience, Then not found is returned', async () => {
    repository.findExperience.mockResolvedValue({
      id: 'experience-1',
      name: 'Project',
      startDate: '2020-01-01',
      endDate: null,
      activity: null,
    });
    repository.updateExperience.mockResolvedValue(null);

    const update = service.updateExperience(user.id, 'experience-1', {});

    await expect(update).rejects.toMatchObject({
      status: 404,
      message: 'Experience not found',
    });
  });

  it('Given an existing experience, When deleting it, Then deletion succeeds', async () => {
    repository.deleteExperience.mockResolvedValue(true);

    const deletion = service.deleteExperience(user.id, 'experience-1');

    await expect(deletion).resolves.toBeUndefined();
  });

  it('Given a missing experience, When deleting it, Then not found is returned', async () => {
    repository.deleteExperience.mockResolvedValue(false);

    const deletion = service.deleteExperience(user.id, 'missing');

    await expect(deletion).rejects.toMatchObject({
      status: 404,
      message: 'Experience not found',
    });
  });

  it('Given valid CV skills, When replacing them, Then the repository result is accepted', async () => {
    repository.replaceCvSkills.mockResolvedValue(true);
    const skills = [{ skillId: '00000000-0000-4000-8000-000000000001' }];

    await service.replaceCvSkills(user.id, skills);

    expect(repository.replaceCvSkills).toHaveBeenCalledWith(user.id, skills);
  });

  it('Given a skill missing from persistence, When replacing CV skills, Then not found is returned', async () => {
    repository.replaceCvSkills.mockRejectedValue(new MissingSkillError());

    const replacement = service.replaceCvSkills(user.id, [
      { skillId: '00000000-0000-4000-8000-000000000001' },
    ]);

    await expect(replacement).rejects.toMatchObject({
      status: 404,
      code: ErrorCode.RESOURCE_NOT_FOUND,
      message: 'Skill not found',
    });
  });

  it('Given a concurrent duplicate skill, When replacing CV skills, Then a conflict is returned', async () => {
    repository.replaceCvSkills.mockRejectedValue({ code: '23505' });

    const replacement = service.replaceCvSkills(user.id, [
      { skillId: '00000000-0000-4000-8000-000000000001' },
    ]);

    await expect(replacement).rejects.toMatchObject({
      status: 409,
      message: 'Duplicate CV skill',
    });
  });

  it('Given a delegator viewing a collaborator, When reading the public profile, Then contact access is enabled', async () => {
    const profile = { collaboratorId: 'collaborator-1' };
    repository.getPublicProfile.mockResolvedValue(profile);

    await service.getPublicProfile(
      { ...user, role: 'delegator' },
      profile.collaboratorId,
    );

    expect(repository.getPublicProfile).toHaveBeenCalledWith(
      user.id,
      profile.collaboratorId,
      true,
    );
  });

  it('Given no public collaborator profile exists, When reading it, Then not found is returned', async () => {
    repository.getPublicProfile.mockResolvedValue(null);

    const profile = service.getPublicProfile(user, 'missing');

    await expect(profile).rejects.toMatchObject({
      status: 404,
      message: 'Collaborator profile not found',
    });
  });
});
