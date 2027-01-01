#ifndef TETORICA_TALK_H
#define TETORICA_TALK_H
#include <stdint.h>

enum TalkPhase { OPENING, TEXT, RELEASE, POLLING, CLOSING, FIELD };
enum TalkEvent { GLYPH=1, WAIT=2, POLL=4, ACCEPT=8, RETURN_FIELD=16 };
typedef struct {
    enum TalkPhase phase;
    unsigned remaining, delay;
} Talk;

int talk_start(Talk *t, unsigned glyphs);
unsigned talk_frame(Talk *t, uint8_t keys, uint8_t speed, uint8_t mask);
#endif
