#ifndef FIELD_H
#define FIELD_H
#include <stdbool.h>

enum Opcode { HAS, IF_FLAG, SAY, GIVE, SET, WARP, END };
enum Key { UP, DOWN, LEFT, RIGHT, ACTION, PAUSE, STEP };
enum { NO_SCRIPT = -1, TRACE_SIZE = 10, MAX_MAPS = 16, MAX_ACTORS = 6 };

typedef struct { enum Opcode op; int a,b,c; } Instruction;
typedef struct { int x,y,script; } Actor;
typedef struct {
    const char **rows;
    int width,height,count,left,right;
    Actor actors[MAX_ACTORS];
} Map;
typedef struct {
    const Map *maps;
    const Instruction **scripts;
    int map,x,y,facing,bridge_item;
} World;
typedef struct { int script,pc,next; } Trace;
typedef struct {
    int map,x,y,facing,script,pc;
    bool paused,dialogue;
    unsigned items,flags,visits[MAX_MAPS];
    Trace trace[TRACE_SIZE];
    int count;
} Field;

void field_start(const World *w, Field *s);
void field_input(const World *w, Field *s, enum Key key);
#endif
