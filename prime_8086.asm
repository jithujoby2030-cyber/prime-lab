; ============================================================================
; prime_8086.asm - Prime Number Checker & Generator (16-bit 8086 MASM)
;
; Compatible with: MASM 5.1 / 6.11 (DOSBox), TASM, and emu8086
; Calling convention for IS_PRIME:
;   Input:  AX = 16-bit unsigned integer n (0 to 65535)
;   Output: AL = 1 (PRIME) or 0 (NOT PRIME)
; ============================================================================

.MODEL SMALL
.STACK 100H

.DATA
    MSG_MENU    DB 13, 10, '=== PRIME LAB (8086 MASM) ===', 13, 10
                DB '1. Check a number (0-65535)', 13, 10
                DB '2. Generate primes up to N', 13, 10
                DB '3. Exit', 13, 10
                DB 'Choice: $'
    MSG_PROMPT  DB 13, 10, 'Enter whole number (0-65535): $'
    MSG_PRIME   DB 13, 10, 'PRIME', 13, 10, '$'
    MSG_NOT     DB 13, 10, 'NOT_PRIME', 13, 10, '$'
    MSG_INVALID DB 13, 10, 'Invalid input (digits 0-9, max 65535)', 13, 10, '$'
    MSG_NL      DB 13, 10, '$'

    LIMIT_VAL   DW 0
    CURR_VAL    DW 0

.CODE
MAIN PROC
    MOV  AX, @DATA
    MOV  DS, AX

MENU_LOOP:
    LEA  DX, MSG_MENU
    MOV  AH, 09H
    INT  21H

    MOV  AH, 01H            ; read single menu key
    INT  21H

    CMP  AL, '1'
    JE   DO_CHECK
    CMP  AL, '2'
    JE   DO_GENERATE
    CMP  AL, '3'
    JE   EXIT_PROG
    JMP  MENU_LOOP

DO_CHECK:
    CALL READ_UINT16        ; returns AX = number, CF = 1 if invalid
    JC   BAD_INPUT
    CALL IS_PRIME           ; returns AL = 1 if prime, 0 otherwise
    CMP  AL, 1
    JE   PRINT_IS_PRIME
    LEA  DX, MSG_NOT
    MOV  AH, 09H
    INT  21H
    JMP  MENU_LOOP

PRINT_IS_PRIME:
    LEA  DX, MSG_PRIME
    MOV  AH, 09H
    INT  21H
    JMP  MENU_LOOP

DO_GENERATE:
    CALL READ_UINT16        ; returns AX = limit, CF = 1 if invalid
    JC   BAD_INPUT
    MOV  LIMIT_VAL, AX

    LEA  DX, MSG_NL
    MOV  AH, 09H
    INT  21H

    MOV  CURR_VAL, 2
GEN_LOOP:
    MOV  AX, CURR_VAL
    CMP  AX, LIMIT_VAL
    JA   GEN_DONE

    CALL IS_PRIME
    CMP  AL, 1
    JNE  GEN_NEXT

    MOV  AX, CURR_VAL
    CALL PRINT_UINT16
    MOV  DL, ' '
    MOV  AH, 02H
    INT  21H

GEN_NEXT:
    CMP  CURR_VAL, 65535    ; prevent 16-bit wrap-around
    JE   GEN_DONE
    INC  CURR_VAL
    JMP  GEN_LOOP

GEN_DONE:
    LEA  DX, MSG_NL
    MOV  AH, 09H
    INT  21H
    JMP  MENU_LOOP

BAD_INPUT:
    LEA  DX, MSG_INVALID
    MOV  AH, 09H
    INT  21H
    JMP  MENU_LOOP

EXIT_PROG:
    MOV  AX, 4C00H
    INT  21H
MAIN ENDP

; ----------------------------------------------------------------------------
; IS_PRIME - Check if 16-bit unsigned integer in AX is prime
;   Input:  AX = n (0..65535)
;   Output: AL = 1 if prime, 0 if not prime
;   Preserves: BX, CX, DX
; ----------------------------------------------------------------------------
IS_PRIME PROC
    PUSH BX
    PUSH CX
    PUSH DX

    CMP  AX, 2              ; compare n with 2
    JB   NOT_PRIME          ; n < 2  -> not prime (0)
    JE   YES_PRIME          ; n == 2 -> prime (1)
    TEST AX, 1              ; test lowest bit (even?)
    JZ   NOT_PRIME          ; even > 2 -> not prime (0)

    MOV  BX, AX             ; BX = n
    MOV  CX, 3              ; CX = divisor = 3

CHECK_LOOP:
    MOV  AX, CX             ; AX = divisor
    MUL  CX                 ; DX:AX = divisor * divisor
    TEST DX, DX             ; if DX != 0, divisor^2 >= 65536 > n
    JNZ  YES_PRIME
    CMP  AX, BX             ; is divisor^2 > n?
    JA   YES_PRIME          ; yes -> no factor found, prime

    MOV  AX, BX             ; AX = n
    XOR  DX, DX             ; DX = 0 for 16-bit unsigned DIV
    DIV  CX                 ; AX = n / CX, DX = n % CX
    TEST DX, DX             ; remainder == 0?
    JZ   NOT_PRIME          ; divisible -> not prime (0)

    ADD  CX, 2              ; next odd divisor (d += 2)
    JMP  CHECK_LOOP

YES_PRIME:
    MOV  AL, 1              ; return 1 (PRIME)
    JMP  IS_PRIME_END

NOT_PRIME:
    XOR  AL, AL             ; return 0 (NOT_PRIME)

IS_PRIME_END:
    POP  DX
    POP  CX
    POP  BX
    RET
IS_PRIME ENDP

; ----------------------------------------------------------------------------
; READ_UINT16 - Read a decimal number (0..65535) from keyboard via INT 21H
;   Output: AX = value, CF = 0 on success; CF = 1 on invalid input or overflow
; ----------------------------------------------------------------------------
READ_UINT16 PROC
    PUSH BX
    PUSH CX
    PUSH DX

    LEA  DX, MSG_PROMPT
    MOV  AH, 09H
    INT  21H

    XOR  BX, BX             ; BX = accumulated result
    XOR  CX, CX             ; CX = digit count
    MOV  SI, 10             ; multiplier = 10

READ_CHAR:
    MOV  AH, 01H
    INT  21H
    CMP  AL, 13             ; Enter key?
    JE   READ_DONE

    CMP  AL, '0'
    JB   READ_ERR
    CMP  AL, '9'
    JA   READ_ERR

    SUB  AL, '0'
    XOR  AH, AH
    PUSH AX                 ; save new digit

    MOV  AX, BX
    MUL  SI                 ; DX:AX = result * 10
    POP  BX                 ; BX = new digit
    TEST DX, DX             ; overflow past 65535?
    JNZ  READ_ERR
    ADD  AX, BX
    JC   READ_ERR           ; overflow past 65535?

    MOV  BX, AX
    INC  CX
    JMP  READ_CHAR

READ_DONE:
    TEST CX, CX             ; reject empty input
    JZ   READ_ERR
    MOV  AX, BX
    CLC
    JMP  READ_EXIT

READ_ERR:
    STC

READ_EXIT:
    POP  DX
    POP  CX
    POP  BX
    RET
READ_UINT16 ENDP

; ----------------------------------------------------------------------------
; PRINT_UINT16 - Print unsigned 16-bit integer in AX in decimal
; ----------------------------------------------------------------------------
PRINT_UINT16 PROC
    PUSH AX
    PUSH BX
    PUSH CX
    PUSH DX

    XOR  CX, CX
    MOV  BX, 10

PUSH_DIGITS:
    XOR  DX, DX
    DIV  BX                 ; AX = quotient, DX = remainder
    ADD  DL, '0'
    PUSH DX
    INC  CX
    TEST AX, AX
    JNZ  PUSH_DIGITS

POP_DIGITS:
    POP  DX
    MOV  AH, 02H
    INT  21H
    LOOP POP_DIGITS

    POP  DX
    POP  CX
    POP  BX
    POP  AX
    RET
PRINT_UINT16 ENDP

END MAIN
