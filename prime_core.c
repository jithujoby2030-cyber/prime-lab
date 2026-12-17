/*
 * prime_core.c - Prime Lab core CLI (C + x86-64 GCC inline assembly)
 *
 * How it works:
 *   - C handles command-line arguments, strict input validation, and printing.
 *   - x86-64 assembly (Intel syntax) implements is_prime(unsigned int n)
 *     using the Linux x86-64 System V calling convention:
 *       input:  n in EDI
 *       output: 1 (prime) or 0 (not prime) in EAX
 *
 * Usage:
 *   ./primecore check <n>       Prints PRIME or NOT_PRIME
 *   ./primecore generate <n>    Prints all primes from 2 to n, space-separated
 */

#include <ctype.h>
#include <errno.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Declare the assembly function so C code can call it like a normal function. */
extern int is_prime(unsigned int n);

/*
 * Top-level x86-64 assembly implementation of is_prime(unsigned int n).
 *
 * Algorithm:
 *   1. If n < 2, return 0 (not prime).
 *   2. If n == 2, return 1 (prime).
 *   3. If n is even (lowest bit is 0), return 0.
 *   4. Test odd divisors d = 3, 5, 7, ...
 *      - Stop and return 1 as soon as d * d > n (using 64-bit multiplication
 *        so d * d never overflows for 32-bit n up to 4,294,967,295).
 *      - If n % d == 0, return 0 (composite).
 */
__asm__(
    ".intel_syntax noprefix\n"
    ".text\n"
    ".globl is_prime\n"
    ".type is_prime, @function\n"
    "is_prime:\n"
    "    cmp  edi, 2\n"
    "    jb   .Lnot\n"
    "    je   .Lyes\n"
    "    test edi, 1\n"
    "    jz   .Lnot\n"
    "    mov  r9d, edi\n"
    "    mov  r8d, 3\n"
    ".Lcheck:\n"
    "    mov  rax, r8\n"
    "    imul rax, r8\n"
    "    cmp  rax, r9\n"
    "    ja   .Lyes\n"
    "    mov  eax, r9d\n"
    "    xor  edx, edx\n"
    "    div  r8d\n"
    "    test edx, edx\n"
    "    jz   .Lnot\n"
    "    add  r8d, 2\n"
    "    jmp  .Lcheck\n"
    ".Lyes:\n"
    "    mov  eax, 1\n"
    "    ret\n"
    ".Lnot:\n"
    "    xor  eax, eax\n"
    "    ret\n"
    ".att_syntax prefix\n"
);

/*
 * parse_uint32 - Strictly parse a decimal string into an unsigned 32-bit int.
 *
 * Accepts ONLY whole numbers from 0 to 4294967295 (UINT_MAX).
 * Rejects empty strings, leading/trailing spaces, signs (-5, +5), decimals (1.2),
 * letters (abc), and numbers that overflow 32-bit unsigned int.
 *
 * Returns 1 on success (writing the value to *out), or 0 on error.
 */
static int parse_uint32(const char *str, unsigned int *out) {
    /* Reject NULL or empty input. */
    if (str == NULL || str[0] == '\0') {
        fprintf(stderr, "Error: input cannot be empty. Enter a whole number between 0 and 4294967295.\n");
        return 0;
    }

    /*
     * strtoul() skips leading whitespace and accepts '+' and '-' signs.
     * Checking the first character directly blocks spaces, negative numbers,
     * and signs before strtoul() even runs.
     */
    if (!isdigit((unsigned char)str[0])) {
        fprintf(stderr, "Error: '%s' is not a valid whole number (digits 0-9 only, no signs or spaces).\n", str);
        return 0;
    }

    /* Convert the string using strtoul() and check the entire string was consumed. */
    errno = 0;
    char *endptr = NULL;
    unsigned long value = strtoul(str, &endptr, 10);

    /* If endptr did not reach the null terminator, there were non-digit chars (e.g. "1.2", "12abc"). */
    if (*endptr != '\0') {
        fprintf(stderr, "Error: '%s' contains invalid characters. Only whole numbers are allowed.\n", str);
        return 0;
    }

    /* Check for overflow past 32-bit unsigned max (4294967295). */
    if (errno == ERANGE || value > (unsigned long)UINT_MAX) {
        fprintf(stderr, "Error: '%s' is out of range. Maximum allowed value is %u.\n", str, UINT_MAX);
        return 0;
    }

    *out = (unsigned int)value;
    return 1;
}

static void print_usage(const char *prog) {
    fprintf(stderr,
            "Usage:\n"
            "  %s check <n>       Check if <n> (0..4294967295) is prime\n"
            "  %s generate <n>    List all primes from 2 to <n>\n",
            prog, prog);
}

int main(int argc, char *argv[]) {
    if (argc != 3) {
        fprintf(stderr, "Error: expected exactly 2 arguments (<command> <number>).\n");
        print_usage(argv[0]);
        return 1;
    }

    const char *command = argv[1];
    unsigned int n = 0;

    if (!parse_uint32(argv[2], &n)) {
        return 1;
    }

    if (strcmp(command, "check") == 0) {
        if (is_prime(n)) {
            printf("PRIME\n");
        } else {
            printf("NOT_PRIME\n");
        }
        return 0;
    }

    if (strcmp(command, "generate") == 0) {
        int printed_any = 0;

        /*
         * Use unsigned long long for the loop counter so that even if n == UINT_MAX,
         * i <= n will not wrap around to 0 and loop forever.
         */
        for (unsigned long long i = 2; i <= (unsigned long long)n; i++) {
            if (is_prime((unsigned int)i)) {
                if (printed_any) {
                    putchar(' ');
                }
                printf("%llu", i);
                printed_any = 1;
            }
        }
        putchar('\n');
        return 0;
    }

    fprintf(stderr, "Error: unknown command '%s'. Use 'check' or 'generate'.\n", command);
    print_usage(argv[0]);
    return 1;
}
