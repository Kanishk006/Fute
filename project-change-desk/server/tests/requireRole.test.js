// Unit tests for requireRole: no database or HTTP needed — we call the
// middleware directly with a fake req and check what it does.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { requireRole } from '../src/middleware/requireRole.js';

function run(middleware, user) {
  let calledNext = false;
  try {
    middleware({ user }, {}, () => {
      calledNext = true;
    });
    return { calledNext };
  } catch (err) {
    return { calledNext, status: err.statusCode, message: err.message };
  }
}

describe('requireRole middleware', () => {
  it('allows a user whose role is in the list', () => {
    assert.deepEqual(run(requireRole('reviewer'), { role: 'reviewer' }), { calledNext: true });
  });

  it('allows any of several roles', () => {
    const mw = requireRole('designer', 'reviewer');
    assert.equal(run(mw, { role: 'designer' }).calledNext, true);
    assert.equal(run(mw, { role: 'reviewer' }).calledNext, true);
  });

  it('returns 403 for a logged-in user with a different role', () => {
    const result = run(requireRole('reviewer'), { role: 'designer' });
    assert.equal(result.calledNext, false);
    assert.equal(result.status, 403);
  });

  it('returns 401 when there is no authenticated user', () => {
    const result = run(requireRole('reviewer'), undefined);
    assert.equal(result.calledNext, false);
    assert.equal(result.status, 401);
  });

  it('throws at setup time for unknown or missing roles (catches typos)', () => {
    assert.throws(() => requireRole('reviwer'), /Unknown: reviwer/);
    assert.throws(() => requireRole(), /needs valid roles/);
  });
});
