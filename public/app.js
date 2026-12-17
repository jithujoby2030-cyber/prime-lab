/**
 * app.js - Prime Lab Frontend Logic
 *
 * Handles:
 *   - Tab switching ("Check a number" vs "Generate primes")
 *   - Live backend /health check with automatic local browser fallback on Windows
 *   - Strict client-side input validation (blocks decimals, negatives, letters, overflow)
 *   - Calling POST /api/check and POST /api/generate
 *   - Chunked rendering of prime chips and Copy all
 */

const MAX_UINT32 = 4294967295n;
const MAX_GENERATE_LIMIT = 1000000n;
const CHIPS_PER_PAGE = 1000;

// DOM references
const healthBadge = document.getElementById('health-badge');
const healthText = document.getElementById('health-text');

const tabCheck = document.getElementById('tab-check');
const tabGenerate = document.getElementById('tab-generate');
const panelCheck = document.getElementById('panel-check');
const panelGenerate = document.getElementById('panel-generate');

const checkForm = document.getElementById('check-form');
const checkInput = document.getElementById('check-input');
const checkBtn = document.getElementById('check-btn');
const checkError = document.getElementById('check-error');
const checkResult = document.getElementById('check-result');
const checkIcon = document.getElementById('check-icon');
const checkVerdict = document.getElementById('check-verdict');
const checkMeta = document.getElementById('check-meta');
const checkRegisters = document.getElementById('check-registers');

const generateForm = document.getElementById('generate-form');
const generateInput = document.getElementById('generate-input');
const generateBtn = document.getElementById('generate-btn');
const generateError = document.getElementById('generate-error');
const generateOutput = document.getElementById('generate-output');
const generateStats = document.getElementById('generate-stats');
const primeGrid = document.getElementById('prime-grid');
const copyAllBtn = document.getElementById('copy-all-btn');
const loadMoreWrap = document.getElementById('load-more-wrap');
const loadMoreBtn = document.getElementById('load-more-btn');

// State for the most recent generator result
let currentPrimes = [];
let renderedCount = 0;

// Automatically falls back to local browser computation when opened directly
// via file:// or when the C + ASM backend is not running.
let useLocalEngine = window.location.protocol === 'file:';

/**
 * Local JS mirror of the x86-64 assembly is_prime(n) algorithm.
 * Used when the C + ASM backend is unavailable.
 */
function isPrimeLocal(n) {
  if (n < 2) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;
  for (let d = 3; d * d <= n; d += 2) {
    if (n % d === 0) return false;
  }
  return true;
}

function generatePrimesLocal(limit) {
  const primes = [];
  if (limit >= 2) primes.push(2);
  for (let n = 3; n <= limit; n += 2) {
    if (isPrimeLocal(n)) primes.push(n);
  }
  return primes;
}

/**
 * Validate raw text from an input field.
 * Rejects empty input, decimals (1.2), negatives (-5), letters (abc), and out-of-range values.
 */
function validateInput(rawText, maxValue, label) {
  const value = rawText.trim();

  if (value.length === 0) {
    return { ok: false, error: `Enter a ${label.toLowerCase()}` };
  }

  if (value.startsWith('-')) {
    return { ok: false, error: 'Negative numbers are not allowed; enter 0 or greater' };
  }

  if (value.includes('.')) {
    return { ok: false, error: 'Decimals are not allowed; enter digits 0–9 only' };
  }

  if (!/^\d+$/.test(value)) {
    return { ok: false, error: 'Digits 0–9 only (no letters, spaces, or symbols)' };
  }

  const num = BigInt(value);
  if (num > maxValue) {
    return {
      ok: false,
      error: `${label} cannot exceed ${maxValue.toLocaleString('en-US')}`,
    };
  }

  return { ok: true, value: num.toString() };
}

function setFieldError(inputEl, errorEl, message) {
  if (message) {
    inputEl.classList.add('invalid');
    errorEl.textContent = message;
    errorEl.hidden = false;
  } else {
    inputEl.classList.remove('invalid');
    errorEl.textContent = '';
    errorEl.hidden = true;
  }
}

function setLoading(buttonEl, isLoading, labelText) {
  buttonEl.disabled = isLoading;
  buttonEl.classList.toggle('loading', isLoading);
  buttonEl.querySelector('.btn-label').textContent = labelText;
}

// --- Tab switching ---
function switchTab(mode) {
  const isCheck = mode === 'check';
  tabCheck.classList.toggle('active', isCheck);
  tabCheck.setAttribute('aria-selected', String(isCheck));
  panelCheck.hidden = !isCheck;

  tabGenerate.classList.toggle('active', !isCheck);
  tabGenerate.setAttribute('aria-selected', String(!isCheck));
  panelGenerate.hidden = isCheck;
}

tabCheck.addEventListener('click', () => switchTab('check'));
tabGenerate.addEventListener('click', () => switchTab('generate'));

// --- Health check on startup ---
function setLocalModeBadge(reason) {
  useLocalEngine = true;
  healthBadge.className = 'health-status health-local';
  healthText.textContent = 'Browser mode';
  healthBadge.title = reason;
}

async function checkBackendHealth() {
  if (window.location.protocol === 'file:') {
    setLocalModeBadge('Running in local browser mode. Start the server via Docker or WSL2 to use primecore.');
    return;
  }

  try {
    const res = await fetch('/health');
    const data = await res.json();
    if (res.ok && data.status === 'ok') {
      useLocalEngine = false;
      healthBadge.className = 'health-status health-ok';
      healthText.textContent = `C + ASM ready · ${data.timeMs} ms`;
    } else {
      setLocalModeBadge(data.error || 'primecore unavailable, using local browser engine');
    }
  } catch {
    setLocalModeBadge('Backend server offline, using local browser engine');
  }
}

// --- Prime Checker ---
// Lucide-style 18px line icons, stroke-width 1.5
const CHECK_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
const CROSS_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;

async function runCheck(rawValue) {
  const check = validateInput(rawValue, MAX_UINT32, 'Number');
  if (!check.ok) {
    setFieldError(checkInput, checkError, check.error);
    checkResult.hidden = true;
    return;
  }

  setFieldError(checkInput, checkError, '');
  setLoading(checkBtn, true, 'Checking');

  try {
    let data;
    let engineLabel = 'x86-64 assembly';

    if (useLocalEngine) {
      const start = performance.now();
      const num = Number(check.value);
      const isPrime = isPrimeLocal(num);
      const timeMs = Math.round((performance.now() - start) * 1000) / 1000;
      data = { number: num, isPrime, timeMs };
      engineLabel = 'browser engine';
    } else {
      const res = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: check.value }),
      });
      data = await res.json();

      if (!res.ok) {
        setFieldError(checkInput, checkError, data.error || 'Request failed');
        checkResult.hidden = true;
        return;
      }
    }

    checkResult.hidden = false;
    checkResult.className = `result-panel ${data.isPrime ? 'is-prime' : 'not-prime'}`;
    checkIcon.innerHTML = data.isPrime ? CHECK_SVG : CROSS_SVG;
    checkVerdict.textContent = data.isPrime ? 'Prime' : 'Not prime';
    checkMeta.textContent = `${data.number.toLocaleString('en-US')} · ${engineLabel} · ${data.timeMs} ms`;
    checkRegisters.innerHTML =
      `<kbd class="reg">AX</kbd><span class="reg-val">${data.number.toLocaleString('en-US')}</span>` +
      `<span class="reg-sep">&rarr;</span>` +
      `<kbd class="reg">AL</kbd><span class="reg-val">${data.isPrime ? '1' : '0'}</span>`;
  } catch {
    setFieldError(checkInput, checkError, 'Could not reach the backend server');
    checkResult.hidden = true;
  } finally {
    setLoading(checkBtn, false, 'Check');
  }
}

checkForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runCheck(checkInput.value);
});

checkInput.addEventListener('input', () => {
  if (!checkError.hidden) {
    setFieldError(checkInput, checkError, '');
  }
});

document.querySelectorAll('[data-check-sample]').forEach((btn) => {
  btn.addEventListener('click', () => {
    checkInput.value = btn.dataset.checkSample;
    runCheck(checkInput.value);
  });
});

// --- Prime Generator ---
function renderNextChipBatch() {
  const nextEnd = Math.min(renderedCount + CHIPS_PER_PAGE, currentPrimes.length);
  const fragment = document.createDocumentFragment();

  for (let i = renderedCount; i < nextEnd; i++) {
    const chip = document.createElement('span');
    chip.className = 'prime-chip';
    chip.textContent = currentPrimes[i];
    fragment.appendChild(chip);
  }

  primeGrid.appendChild(fragment);
  renderedCount = nextEnd;

  const remaining = currentPrimes.length - renderedCount;
  if (remaining > 0) {
    loadMoreWrap.hidden = false;
    loadMoreBtn.textContent = `Show more (${remaining.toLocaleString('en-US')} remaining)`;
  } else {
    loadMoreWrap.hidden = true;
  }
}

async function runGenerate(rawValue) {
  const check = validateInput(rawValue, MAX_GENERATE_LIMIT, 'Limit');
  if (!check.ok) {
    setFieldError(generateInput, generateError, check.error);
    generateOutput.hidden = true;
    return;
  }

  setFieldError(generateInput, generateError, '');
  setLoading(generateBtn, true, 'Generating');

  try {
    let data;

    if (useLocalEngine) {
      const start = performance.now();
      const limit = Number(check.value);
      const primes = generatePrimesLocal(limit);
      const timeMs = Math.round((performance.now() - start) * 1000) / 1000;
      data = { limit, primes, count: primes.length, timeMs };
    } else {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: check.value }),
      });
      data = await res.json();

      if (!res.ok) {
        setFieldError(generateInput, generateError, data.error || 'Request failed');
        generateOutput.hidden = true;
        return;
      }
    }

    currentPrimes = data.primes;
    renderedCount = 0;
    primeGrid.innerHTML = '';
    generateOutput.hidden = false;
    copyAllBtn.textContent = 'Copy all';
    copyAllBtn.disabled = currentPrimes.length === 0;

    generateStats.innerHTML =
      `<strong>${data.count.toLocaleString('en-US')}</strong> ` +
      `${data.count === 1 ? 'prime' : 'primes'} up to ` +
      `<strong>${data.limit.toLocaleString('en-US')}</strong> ` +
      `· ${data.timeMs} ms`;

    if (currentPrimes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = `No prime numbers up to ${data.limit}`;
      primeGrid.appendChild(empty);
      loadMoreWrap.hidden = true;
    } else {
      renderNextChipBatch();
    }
  } catch {
    setFieldError(generateInput, generateError, 'Could not reach the backend server');
    generateOutput.hidden = true;
  } finally {
    setLoading(generateBtn, false, 'Generate');
  }
}

generateForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runGenerate(generateInput.value);
});

generateInput.addEventListener('input', () => {
  if (!generateError.hidden) {
    setFieldError(generateInput, generateError, '');
  }
});

loadMoreBtn.addEventListener('click', renderNextChipBatch);

document.querySelectorAll('[data-gen-sample]').forEach((btn) => {
  btn.addEventListener('click', () => {
    generateInput.value = btn.dataset.genSample;
    runGenerate(generateInput.value);
  });
});

copyAllBtn.addEventListener('click', async () => {
  if (currentPrimes.length === 0) return;

  const text = currentPrimes.join(' ');
  try {
    await navigator.clipboard.writeText(text);
    copyAllBtn.textContent = 'Copied';
    setTimeout(() => {
      copyAllBtn.textContent = 'Copy all';
    }, 1800);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    document.body.removeChild(area);
    copyAllBtn.textContent = 'Copied';
    setTimeout(() => {
      copyAllBtn.textContent = 'Copy all';
    }, 1800);
  }
});

// Initial health check
checkBackendHealth();
