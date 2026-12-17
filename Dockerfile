# Linux x86-64 container for Prime Lab (C + x86-64 GCC assembly + Node.js Express)
FROM node:20-bookworm-slim

# Install gcc and make so we can compile prime_core.c into ./primecore
RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc libc6-dev make \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Node.js dependencies first for better Docker layer caching
COPY package.json ./
RUN npm install --omit=dev

# Copy source code, frontend assets, and test files
COPY prime_core.c Makefile server.js ./
COPY public ./public
COPY tests ./tests

# Compile the C + x86-64 assembly binary and ensure test script is executable
RUN make && chmod +x tests/test_core.sh

EXPOSE 3000

ENV PORT=3000

CMD ["npm", "start"]
