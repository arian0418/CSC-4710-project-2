import test from 'node:test';
import assert from 'node:assert/strict';
import {
  request,
  reportPath,
  reports,
  escapeHTML,
  optional,
  estimate,
} from './api.js';
test('offers ten business reports', () => {
  assert.equal(reports.length, 10);
});

for (const [key] of reports) {
  test(`builds the dashboard path for ${key}`, () => {
    const suffix = key === 'sales' ? '?month=2026-03' : '';
    assert.equal(reportPath(key, '2026-03'), `/dashboard/${key}${suffix}`);
  });
}

test('rejects an unknown report', () => {
  assert.throws(() => reportPath('bad'), /Unknown report/);
});

test('rejects an invalid sales month', () => {
  assert.throws(() => reportPath('sales', '2026-13'), /Select a valid month/);
});

test('escape untrusted HTML', () =>
  assert.equal(escapeHTML('<script>"&'), '&lt;script&gt;&quot;&amp;'));
test('optional values preserve zero', () =>
  assert.deepEqual(optional(optional({}, 'empty', ''), 'zero', 0), {
    zero: 0,
  }));
test('square feet waste calculation', () =>
  assert.deepEqual(estimate(500, 10, { unit: 'sqft', unit_price: 4 }), {
    quantity: 550,
    cost: 2200,
  }));
test('box rounding', () =>
  assert.deepEqual(
    estimate(100, 10, { unit: 'box', coverage: 24, unit_price: 30 }),
    { quantity: 5, cost: 150 },
  ));
test('posts JSON with the bearer token and returns the response body', async () => {
  let sentRequest;
  const result = await request('/projects', {
    method: 'POST',
    token: 'test',
    body: { budget: 100 },
    fetcher: async (url, options) => {
      sentRequest = { url, ...options };
      return { ok: true, json: async () => ({ id: 1 }) };
    },
  });

  assert.deepEqual(
    { sentRequest, result },
    {
      sentRequest: {
        url: 'http://127.0.0.1:5050/projects',
        method: 'POST',
        headers: {
          Authorization: 'Bearer test',
          'Content-Type': 'application/json',
        },
        body: '{"budget":100}',
      },
      result: { id: 1 },
    },
  );
});

test('API errors preserve status', async () => {
  await assert.rejects(
    request('/me', {
      fetcher: async () => ({
        ok: false,
        status: 401,
        json: async () => ({ message: 'Expired' }),
      }),
    }),
    { message: 'Expired', status: 401 },
  );
});

test('network failure', async () => {
  await assert.rejects(
    request('/me', {
      fetcher: async () => {
        throw Error('offline');
      },
    }),
    /Cannot reach backend/,
  );
});

test('non JSON error', async () => {
  await assert.rejects(
    request('/me', {
      fetcher: async () => ({
        ok: false,
        status: 500,
        json: async () => {
          throw Error();
        },
      }),
    }),
    /Invalid API response/,
  );
});
