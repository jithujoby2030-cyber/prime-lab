/**
 * server.js - Prime Lab Backend (Node.js + Express)
 *
 * Responsibilities:
 *   1. Serve the static frontend from ./public
 *   2. Expose POST /api/check, POST /api/generate, and GET /health
 *   3. Strictly validate every input before invoking the compiled ./primecore binary
 *   4. Run ./primecore with execFile() (argument array, NEVER a shell string)
 *      with a timeout and output buffer limit
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const app = express();

// Configuration constants
const PORT = Number(process.env.PORT) || 3000;
const BINARY_PATH = process.env.PRIMECORE_PATH || path.join(__dirname, 'primecore');
const MAX_UINT32 = 4294967295n;
const MAX_GENERATE_LIMIT = 1000000n;
const PROCESS_TIMEOUT_MS = Number(process.env.PROCESS_TIMEOUT_MS) || 10000;
// 78,498 primes up to 1,000,000 take ~550 KB of text; 8 MB gives plenty of headroom.
const MAX_BUFFER_BYTES = 8 * 1024 * 1024;

// Parse JSON request bodies (limit payload size to keep things safe)
app.use(express.json({ limit: '16kb' }));

// Return clean JSON if the client sends malformed JSON
app.use((err, _req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON in request body.' });
  }
  return next(err);
});

// Serve the static frontend from ./public
app.use(express.static(path.join(__dirname, 'public')));

/**
 * Validate that a raw input value is a whole number (digits 0-9 only)
 * within [0, maxValue].
 *
 * Returns { ok: true, normalized: string, numeric: number }
 *      or { ok: false, error: string }
 */
function validateWholeNumber(rawValue, maxValue, label) {
  if (rawValue === undefined || rawValue === null) {
    return { ok: false, error: `${label} is required.` };
  }

  // Only accept strings or numbers (reject booleans, arrays, objects)
  if (typeof rawValue !== 'string' && typeof rawValue !== 'number') {
    return { ok: false, error: `${label} must be a whole number (digits 0-9 only).` };
  }

  if (typeof rawValue === 'number' && !Number.isFinite(rawValue)) {
    return { ok: false, error: `${label} must be a finite whole number.` };
  }

  const text = String(rawValue);

  if (text.length === 0) {
    return { ok: false, error: `${label} cannot be empty.` };
  }

  // Digits-only check: blocks decimals (1.2), negatives (-5), signs (+5), spaces, and letters
  if (!/^\d+$/.test(text)) {
    return {
      ok: false,
      error: `${label} must contain digits 0-9 only (no decimals, negatives, spaces, or letters).`,
    };
  }

  const big = BigInt(text);
  if (big > maxValue) {
    return {
      ok: false,
      error: `${label} must be between 0 and ${maxValue.toLocaleString('en-US')}.`,
    };
  }

  // Canonical string without unnecessary leading zeros (e.g. "007" -> "7")
  const normalized = big.toString();
  return { ok: true, normalized, numeric: Number(big) };
}

/**
 * Run the compiled C + assembly binary with an argument array (never a shell).
 * Measures execution time in milliseconds using high-resolution monotonic clock.
 */
function runPrimeCore(args) {
  return new Promise((resolve, reject) => {
    const startNs = process.hrtime.bigint();

    execFile(
      BINARY_PATH,
      args,
      {
        timeout: PROCESS_TIMEOUT_MS,
        maxBuffer: MAX_BUFFER_BYTES,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        const timeMs = Math.round(elapsedMs * 1000) / 1000;

        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          error.timeMs = timeMs;
          return reject(error);
        }

        return resolve({
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          timeMs,
        });
      }
    );
  });
}

/**
 * Translate a child_process error into a clear HTTP status code and JSON message.
 */
function handleProcessError(res, err) {
  if (err.code === 'ENOENT') {
    return res.status(503).json({
      error: 'The primecore binary was not found. Build it first with "make" (Linux/WSL) or Docker.',
    });
  }

  if (err.killed || err.signal === 'SIGTERM') {
    return res.status(504).json({
      error: `Calculation timed out after ${PROCESS_TIMEOUT_MS / 1000} seconds.`,
    });
  }

  const detail = (err.stderr || err.message || 'Unknown binary error').trim();
  return res.status(500).json({ error: detail });
}

/**
 * GET /health
 * Verifies the primecore binary exists on disk and passes a live sanity check
 * by running `./primecore check 7` and confirming it outputs "PRIME".
 */
app.get('/health', async (_req, res) => {
  if (!fs.existsSync(BINARY_PATH)) {
    return res.status(503).json({
      status: 'error',
      binaryExists: false,
      error: `primecore binary not found at ${BINARY_PATH}`,
    });
  }

  try {
    const { stdout, timeMs } = await runPrimeCore(['check', '7']);
    if (stdout !== 'PRIME') {
      return res.status(503).json({
        status: 'error',
        binaryExists: true,
        error: `Unexpected health check output for 7: "${stdout}"`,
      });
    }

    return res.json({
      status: 'ok',
      binaryExists: true,
      check7: stdout,
      timeMs,
    });
  } catch (err) {
    return res.status(503).json({
      status: 'error',
      binaryExists: true,
      error: (err.stderr || err.message || 'primecore health check failed').trim(),
    });
  }
});

/**
 * POST /api/check
 * Body: { "number": 97 } (or "97")
 * Response: { number, result: "PRIME" | "NOT_PRIME", isPrime, timeMs }
 */
app.post('/api/check', async (req, res) => {
  const validation = validateWholeNumber(req.body?.number, MAX_UINT32, 'Number');
  if (!validation.ok) {
    return res.status(400).json({ error: validation.error });
  }

  try {
    const { stdout, timeMs } = await runPrimeCore(['check', validation.normalized]);
    const isPrime = stdout === 'PRIME';

    if (stdout !== 'PRIME' && stdout !== 'NOT_PRIME') {
      return res.status(500).json({ error: `Unexpected output from primecore: ${stdout}` });
    }

    return res.json({
      number: validation.numeric,
      result: stdout,
      isPrime,
      timeMs,
    });
  } catch (err) {
    return handleProcessError(res, err);
  }
});

/**
 * POST /api/generate
 * Body: { "limit": 100 } (or "100")
 * Response: { limit, primes: number[], count, timeMs }
 */
app.post('/api/generate', async (req, res) => {
  const validation = validateWholeNumber(req.body?.limit, MAX_GENERATE_LIMIT, 'Limit');
  if (!validation.ok) {
    return res.status(400).json({ error: validation.error });
  }

  try {
    const { stdout, timeMs } = await runPrimeCore(['generate', validation.normalized]);
    const primes = stdout.length === 0 ? [] : stdout.split(' ').map(Number);

    return res.json({
      limit: validation.numeric,
      primes,
      count: primes.length,
      timeMs,
    });
  } catch (err) {
    return handleProcessError(res, err);
  }
});

// Start the server only when executed directly (allows tests to import `app`)
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Prime Lab server listening on http://localhost:${PORT}`);
    console.log(`Using primecore binary: ${BINARY_PATH}`);
  });
}

module.exports = { app, validateWholeNumber };
