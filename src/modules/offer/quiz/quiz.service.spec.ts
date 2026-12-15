import { ErrorCode } from '../../../common/errors/error-codes';
import { QuizService } from './quiz.service';
import {
  QuizAlreadySubmittedError,
  QuizLockedError,
  QuizNotFoundError,
  QuizOptionError,
  QuizOrderError,
  QuizTaskClosedError,
  RetestUnavailableError,
} from './quiz.repository';
import type { QuizRepository } from './quiz.repository';
import type { PublicUser } from '../../identity/auth/types/registration';
import type { QuizAttemptRecord } from './quiz.repository';

const user: PublicUser = {
  id: 'collaborator-1',
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  phoneNumber: '+2290197123456',
  profession: 'Developer',
  role: 'both',
};

const attempt: QuizAttemptRecord = {
  id: 'attempt-1',
  quizId: 'quiz-1',
  startedAt: new Date(),
  submittedAt: null,
  score: null,
  expiresAt: new Date(Date.now() + 60_000),
  questions: [],
};

describe('US-14/US-23/US-24 QuizService', () => {
  let service: QuizService;
  let repository: Record<string, jest.Mock>;

  beforeEach(() => {
    repository = {
      saveQuiz: jest.fn().mockResolvedValue({
        id: 'quiz-1',
        title: 'Quiz',
        taskId: 'task-1',
        questions: [],
      }),
      getQuiz: jest.fn(),
      startOrResumeAttempt: jest.fn().mockResolvedValue('attempt-1'),
      createRetest: jest.fn(),
      getAttempt: jest.fn().mockResolvedValue(attempt),
      answerQuestion: jest.fn().mockResolvedValue('saved'),
      submitAttempt: jest.fn().mockResolvedValue({
        id: 'attempt-1',
        submittedAt: new Date(),
        score: 75,
        totalQuestions: 4,
      }),
    };
    service = new QuizService(repository as unknown as QuizRepository);
  });

  it('Given a quiz with duplicate options ignoring case, When saving it, Then validation fails', async () => {
    const input = {
      title: 'Quiz',
      questions: [
        {
          statement: 'A sufficiently long question?',
          durationSeconds: 60,
          options: [
            { title: 'Choice', isCorrect: true },
            { title: ' choice ', isCorrect: false },
          ],
        },
      ],
    };

    const saveQuiz = service.saveQuiz(user, 'task-1', input);

    await expect(saveQuiz).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
    });
  });

  it('Given a question with multiple correct options, When saving the quiz, Then validation fails', async () => {
    const input = {
      title: 'Quiz',
      questions: [
        {
          statement: 'A sufficiently long question?',
          durationSeconds: 60,
          options: [
            { title: 'Choice A', isCorrect: true },
            { title: 'Choice B', isCorrect: true },
          ],
        },
      ],
    };

    const saveQuiz = service.saveQuiz(user, 'task-1', input);

    await expect(saveQuiz).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
    });
  });

  it('Given a valid quiz definition, When saving it, Then it is persisted for the task owner', async () => {
    const input = {
      title: 'Quiz',
      questions: [
        {
          statement: 'A sufficiently long question?',
          durationSeconds: 60,
          options: [
            { title: 'Choice A', isCorrect: true },
            { title: 'Choice B', isCorrect: false },
          ],
        },
      ],
    };

    await service.saveQuiz(user, 'task-1', input);

    expect(repository.saveQuiz).toHaveBeenCalledWith(
      'task-1',
      user.id,
      expect.objectContaining({ title: 'Quiz' }),
    );
  });

  it('Given an attempt locked by a prior start, When saving a quiz, Then the conflict is mapped', async () => {
    repository.saveQuiz.mockRejectedValue(new QuizLockedError());

    const saveQuiz = service.saveQuiz(user, 'task-1', {
      title: 'Quiz',
      questions: [
        {
          statement: 'A sufficiently long question?',
          durationSeconds: 60,
          options: [
            { title: 'Choice A', isCorrect: true },
            { title: 'Choice B', isCorrect: false },
          ],
        },
      ],
    });

    await expect(saveQuiz).rejects.toMatchObject({
      code: ErrorCode.QUIZ_LOCKED,
    });
  });

  it('Given an expired quiz attempt, When reading it, Then the server submits it and returns its score', async () => {
    repository.getAttempt
      .mockResolvedValueOnce({
        ...attempt,
        expiresAt: new Date(Date.now() - 1),
      })
      .mockResolvedValueOnce({
        ...attempt,
        submittedAt: new Date(),
        score: 75,
      });

    const result = await service.getAttempt(user, 'attempt-1');

    expect({
      submittedAtIsDate: result.submittedAt instanceof Date,
      score: result.score,
    }).toEqual({ submittedAtIsDate: true, score: 75 });
  });

  it('Given a submitted attempt, When submitting it again, Then a conflict is returned', async () => {
    repository.submitAttempt.mockRejectedValue(new QuizAlreadySubmittedError());

    const submission = service.submit(user, 'attempt-1');

    await expect(submission).rejects.toMatchObject({
      code: ErrorCode.QUIZ_ALREADY_SUBMITTED,
    });
  });

  it('Given a valid answer to the current question, When saving it, Then the attempt owner is used', async () => {
    const answer = {
      attemptId: 'attempt-1',
      questionId: 'question-1',
      optionId: 'option-1',
    };

    await service.answer(
      user,
      answer.attemptId,
      answer.questionId,
      answer.optionId,
    );

    expect(repository.answerQuestion).toHaveBeenCalledWith(
      answer.attemptId,
      user.id,
      answer.questionId,
      answer.optionId,
    );
  });

  it('Given a task quiz, When reading it as a collaborator, Then collaborator visibility is requested', async () => {
    const quiz = { id: 'quiz-1', taskId: 'task-1', title: 'Quiz' };
    repository.getQuiz.mockResolvedValue(quiz);

    await service.getQuiz(user, 'task-1');

    expect(repository.getQuiz).toHaveBeenCalledWith('task-1', user.id, true);
  });

  it('Given no quiz exists, When reading a task quiz, Then not found is returned', async () => {
    repository.getQuiz.mockResolvedValue(null);

    const result = service.getQuiz(user, 'missing');

    await expect(result).rejects.toMatchObject({
      status: 404,
      message: 'Quiz not found',
    });
  });

  it('Given an empty quiz, When saving it, Then question validation fails', async () => {
    const input = { title: 'Quiz', questions: [] };

    const save = service.saveQuiz(user, 'task-1', input);

    await expect(save).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      fieldErrors: { questions: { code: 'INVALID_LENGTH' } },
    });
  });

  it('Given a concurrent quiz for the task, When saving it, Then a conflict is returned', async () => {
    repository.saveQuiz.mockRejectedValue({ code: '23505' });
    const input = {
      title: 'Quiz',
      questions: [
        {
          statement: 'A sufficiently long question?',
          durationSeconds: 60,
          options: [
            { title: 'Choice A', isCorrect: true },
            { title: 'Choice B', isCorrect: false },
          ],
        },
      ],
    };

    const save = service.saveQuiz(user, 'task-1', input);

    await expect(save).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.CONFLICT,
    });
  });

  it('Given a missing task, When saving a quiz, Then not found is returned', async () => {
    repository.saveQuiz.mockResolvedValue(null);
    const input = {
      title: 'Quiz',
      questions: [
        {
          statement: 'A sufficiently long question?',
          durationSeconds: 60,
          options: [
            { title: 'Choice A', isCorrect: true },
            { title: 'Choice B', isCorrect: false },
          ],
        },
      ],
    };

    const save = service.saveQuiz(user, 'missing', input);

    await expect(save).rejects.toMatchObject({
      status: 404,
      message: 'Task not found',
    });
  });

  it('Given an active quiz attempt, When starting an attempt, Then the attempt is returned', async () => {
    repository.startOrResumeAttempt.mockResolvedValue(attempt.id);
    repository.getAttempt.mockResolvedValue(attempt);

    const result = await service.startAttempt(user, 'task-1');

    expect(result).toBe(attempt);
  });

  it('Given a closed task, When starting a quiz attempt, Then the task error is mapped', async () => {
    repository.startOrResumeAttempt.mockRejectedValue(
      new QuizTaskClosedError(),
    );

    const start = service.startAttempt(user, 'task-1');

    await expect(start).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.TASK_NOT_PUBLISHED,
    });
  });

  it('Given a missing attempt, When starting a quiz, Then not found is returned', async () => {
    repository.startOrResumeAttempt.mockResolvedValue(attempt.id);
    repository.getAttempt.mockResolvedValue(null);

    const start = service.startAttempt(user, 'task-1');

    await expect(start).rejects.toMatchObject({
      status: 404,
      message: 'Quiz attempt not found',
    });
  });

  it('Given an unknown attempt, When reading it, Then not found is returned', async () => {
    repository.getAttempt.mockRejectedValue(new QuizNotFoundError());

    const result = service.getAttempt(user, 'missing');

    await expect(result).rejects.toMatchObject({
      status: 404,
      message: 'Quiz or attempt not found',
    });
  });

  it('Given an expired answer attempt, When saving an answer, Then the attempt is finalized', async () => {
    const submission = {
      id: attempt.id,
      submittedAt: new Date(),
      score: 50,
      totalQuestions: 2,
    };
    repository.answerQuestion.mockResolvedValue('expired');
    repository.submitAttempt.mockResolvedValue(submission);

    const answer = service.answer(user, attempt.id, 'question-1', 'option-1');

    await expect(answer).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.INVALID_STATUS,
      details: { submitted: true, score: 50, totalQuestions: 2 },
    });
  });

  it('Given an invalid option, When saving an answer, Then validation error is returned', async () => {
    repository.answerQuestion.mockRejectedValue(new QuizOptionError());

    const answer = service.answer(
      user,
      attempt.id,
      'question-1',
      'missing-option',
    );

    await expect(answer).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      fieldErrors: { optionId: { code: 'INVALID_VALUE' } },
    });
  });

  it('Given an out-of-order answer, When saving it, Then invalid status is returned', async () => {
    repository.answerQuestion.mockRejectedValue(new QuizOrderError());

    const answer = service.answer(user, attempt.id, 'question-2', 'option-1');

    await expect(answer).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.INVALID_STATUS,
    });
  });

  it('Given a submitted attempt result, When submitting the quiz, Then the repository result is returned', async () => {
    const submission = {
      id: attempt.id,
      submittedAt: new Date(),
      score: 75,
      totalQuestions: 4,
    };
    repository.submitAttempt.mockResolvedValue(submission);

    const result = await service.submit(user, attempt.id);

    expect(result).toBe(submission);
  });

  it('Given a retest available for a collaborator, When creating it, Then the attempt is returned', async () => {
    repository.createRetest.mockResolvedValue(attempt.id);
    repository.getAttempt.mockResolvedValue(attempt);

    const result = await service.createRetest(user, 'task-1', 'collaborator-2');

    expect(result).toBe(attempt);
  });

  it('Given a retest is unavailable, When creating one, Then invalid status is returned', async () => {
    repository.createRetest.mockRejectedValue(new RetestUnavailableError());

    const retest = service.createRetest(user, 'task-1', 'collaborator-2');

    await expect(retest).rejects.toMatchObject({
      status: 409,
      code: ErrorCode.INVALID_STATUS,
    });
  });
});
