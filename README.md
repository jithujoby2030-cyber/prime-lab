# Prime Lab

**Prime Lab** is a prime number checker and prime number generator built with a **C + x86-64 assembly** core (`prime_core.c`), a **Node.js + Express** backend (`server.js`), and a plain **HTML/CSS/JS** dark-themed frontend (`public/`).

- **C (`prime_core.c`)** handles CLI argument parsing, strict `strtoul` input validation (`0` to `4,294,967,295`), and output formatting.
- **x86-64 Assembly (`is_prime`)** runs inside a top-level GCC `__asm__` block using the Linux x86-64 System V ABI (`EDI` input, `EAX` return).
- **Express (`server.js`)** validates requests, invokes `./primecore` safely via `child_process.execFile` (never a shell string), caps generation at `1,000,000`, and exposes `/health`, `/api/check`, and `/api/generate`.

---

## Option 1 (Recommended on Windows): Run with Docker Desktop

Because `is_prime` uses the **Linux x86-64 ABI** and GCC inline assembly, Docker Desktop is the easiest way to build and run Prime Lab from Windows (`C:\Prime`).

1. Open PowerShell in `C:\Prime` and build the Linux image (this compiles `primecore` with `gcc` inside the container):
   ```powershell
   docker build -t prime-lab .
   ```

2. Start the server on port `3000`:
   ```powershell
   docker run --rm -p 3000:3000 prime-lab
   ```

3. Open **http://localhost:3000** in your browser.

4. Verify the health endpoint:
   ```powershell
   curl http://localhost:3000/health
   ```
   Expected response:
   ```json
   {"status":"ok","binaryExists":true,"check7":"PRIME","timeMs":1.23}
   ```

### Run the tests inside Docker
```powershell
# Run the C + assembly CLI test suite
docker run --rm prime-lab make test

# Run the Node.js API test suite
docker run --rm prime-lab npm test
```

---

## Option 2 (Windows): Run with WSL2 Ubuntu

1. Open **Ubuntu (WSL2)** and navigate to your Windows workspace:
   ```bash
   cd /mnt/c/Prime
   ```

2. Install GCC, Make, and Node.js (18+) if you don't have them yet:
   ```bash
   sudo apt update
   sudo apt install -y build-essential nodejs npm
   ```

3. Compile the C + assembly binary and install Express:
   ```bash
   make
   npm install
   ```

4. Run the tests:
   ```bash
   make test
   npm test
   ```

5. Start the server:
   ```bash
   npm start
   ```

6. Open **http://localhost:3000** in your Windows browser.

---

## Option 3: Native Linux (x86-64)

```bash
make
npm install
make test
npm test
npm start
```

---

## CLI Usage (`./primecore`)

```bash
./primecore check 7919        # -> PRIME
./primecore check 9           # -> NOT_PRIME
./primecore check 4294967291  # -> PRIME
./primecore generate 30       # -> 2 3 5 7 11 13 17 19 23 29
```

Invalid inputs (`1.2`, `-5`, `abc`, empty string, or numbers above `4294967295`) print an error message to `stderr` and exit with code `1`.

## API Endpoints

| Method & Path | Request Body | Response |
|---|---|---|
| `GET /health` | — | Verifies `./primecore` exists and `check 7` returns `PRIME` |
| `POST /api/check` | `{ "number": 7919 }` | `{ "number": 7919, "result": "PRIME", "isPrime": true, "timeMs": ... }` |
| `POST /api/generate` | `{ "limit": 30 }` | `{ "limit": 30, "primes": [2, 3, ...], "count": 10, "timeMs": ... }` |

## Line Endings (Windows → Linux)

This repo includes `.gitattributes` and `.editorconfig` enforcing **LF (`\n`)** line endings so `tests/test_core.sh`, `Makefile`, and `Dockerfile` never break with `\r` errors when edited on Windows and executed in Docker or WSL2.
