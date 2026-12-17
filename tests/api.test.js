/**
 * tests/api.test.js - Automated API tests for Prime Lab (Node built-in test runner)
 *
 * Run with:
 *   npm test
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('../server');

let server;
let baseUrl;

async function postJson(endpoint, body) {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, data };
}

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe('GET /health', () => {
  it('confirms primecore exists and passes check 7 -> PRIME', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const data = await res.json();

    assert.equal(res.status, 200);
    assert.equal(data.status, 'ok');
    assert.equal(data.binaryExists, true);
    assert.equal(data.check7, 'PRIME');
    assert.equal(typeof data.timeMs, 'number');
  });
});

describe('POST /api/check - valid numbers', () => {
  const cases = [
    { input: 0, expected: 'NOT_PRIME', isPrime: false },
    { input: 1, expected: 'NOT_PRIME', isPrime: false },
    { input: 2, expected: 'PRIME', isPrime: true },
    { input: 3, expected: 'PRIME', isPrime: true },
    { input: 4, expected: 'NOT_PRIME', isPrime: false },
    { input: 9, expected: 'NOT_PRIME', isPrime: false },
    { input: 97, expected: 'PRIME', isPrime: true },
    { input: 7919, expected: 'PRIME', isPrime: true },
    { input: 4294967291, expected: 'PRIME', isPrime: true },
  ];

  for (const { input, expected, isPrime } of cases) {
    it(`checks ${input} -> ${expected}`, async () => {
      const { status, data } = await postJson('/api/check', { number: input });

      assert.equal(status, 200);
      assert.equal(data.number, input);
      assert.equal(data.result, expected);
      assert.equal(data.isPrime, isPrime);
      assert.equal(typeof data.timeMs, 'number');
    });
  }
});

describe('POST /api/check - invalid inputs', () => {
  const invalidCases = [
    { label: 'decimal 1.2 (string)', value: '1.2' },
    { label: 'decimal 1.2 (number)', value: 1.2 },
    { label: 'negative -5 (string)', value: '-5' },
    { label: 'negative -5 (number)', value: -5 },
    { label: 'letters abc', value: 'abc' },
    { label: 'empty string', value: '' },
    { label: 'overflow 4294967296', value: '4294967296' },
    { label: 'shell injection attempt', value: '7; ls' },
  ];

  for (const { label, value } of invalidCases) {
    it(`rejects ${label} with HTTP 400`, async () => {
      const { status, data } = await postJson('/api/check', { number: value });

      assert.equal(status, 400);
      assert.equal(typeof data.error, 'string');
      assert.ok(data.error.length > 0);
    });
  }
});

describe('POST /api/generate', () => {
  it('generates primes up to 30', async () => {
    const { status, data } = await postJson('/api/generate', { limit: 30 });

    assert.equal(status, 200);
    assert.equal(data.limit, 30);
    assert.deepEqual(data.primes, [2, 3, 5, 7, 11, 13, 17, 19, 23, 29]);
    assert.equal(data.count, 10);
    assert.equal(typeof data.timeMs, 'number');
  });

  it('returns an empty list for limit 1', async () => {
    const { status, data } = await postJson('/api/generate', { limit: 1 });

    assert.equal(status, 200);
    assert.deepEqual(data.primes, []);
    assert.equal(data.count, 0);
  });

  it('rejects limits above 1,000,000', async () => {
    const { status, data } = await postJson('/api/generate', { limit: 1000001 });

    assert.equal(status, 400);
    assert.match(data.error, /1,000,000/);
  });

  it('rejects invalid generator inputs (1.2, -5, abc, empty)', async () => {
    for (const bad of ['1.2', '-5', 'abc', '']) {
      const { status, data } = await postJson('/api/generate', { limit: bad });
      assert.equal(status, 400);
      assert.ok(data.error.length > 0);
    }
  });
});
