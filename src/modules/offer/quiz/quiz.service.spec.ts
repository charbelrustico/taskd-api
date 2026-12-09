import { ErrorCode } from '../../../common/errors/error-codes';
import { QuizService } from './quiz.service';
import { QuizAlreadySubmittedError, QuizLockedError } from './quiz.repository';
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
});
