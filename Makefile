CC      := gcc
CFLAGS  := -O2 -Wall -Wextra -std=c11
LDFLAGS := -Wl,-z,noexecstack
TARGET  := primecore

.PHONY: all clean test

all: $(TARGET)

$(TARGET): prime_core.c
	$(CC) $(CFLAGS) prime_core.c -o $(TARGET) $(LDFLAGS)

test: $(TARGET)
	bash tests/test_core.sh

clean:
	rm -f $(TARGET)
