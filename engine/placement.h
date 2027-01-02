#ifndef TETORICA_PLACEMENT_H
#define TETORICA_PLACEMENT_H
#include <stdint.h>
#include <stddef.h>

typedef struct {
    uint8_t cells[4096];
    int x, y, last_x, last_y;
} Placement;

// Op A tests one unpacked state. A false result ends the terrain stream.
int placement_continue(const uint8_t states[16],unsigned id,unsigned min,unsigned max);

// Start with a zeroed Placement. Pass decoded short-arc pairs only for op 5.
int placement_draw(Placement *p, unsigned op, int x, int y, uint8_t a, uint8_t b,
                   const uint8_t *arc, size_t pairs);
int placement_events(Placement *p, unsigned tile_count);
int placement_mark(Placement *p, int x, int y);
typedef struct { uint8_t x, y, mask, remaining; } FieldWalker;
enum WalkResult { WALK_IDLE, WALK_START, WALK_MOVING, WALK_ARRIVED,
                  WALK_OCCUPIED, WALK_BLOCKED, WALK_UNSUPPORTED };
enum WalkResult placement_down(Placement *p, FieldWalker *w,
                               const uint8_t attributes[32], int down);
#endif
