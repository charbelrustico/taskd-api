import { HealthController } from './health.controller';

describe('TECH-01 HealthController', () => {
  it('Given a health controller, When reading its status, Then the status is ok', () => {
    const controller = new HealthController();

    const result = controller.getHealth();

    expect(result.status).toBe('ok');
  });

  it('Given a health controller, When reading its status, Then the timestamp is a string', () => {
    const controller = new HealthController();

    const result = controller.getHealth();

    expect(typeof result.timestamp).toBe('string');
  });

  it('Given a health controller, When reading its status, Then the timestamp is a valid date', () => {
    const controller = new HealthController();

    const result = controller.getHealth();

    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
  });
});
