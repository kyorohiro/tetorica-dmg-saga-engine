#ifndef TETORICA_PLACEMENT_H
#define TETORICA_PLACEMENT_H
#include <stdint.h>
#include <stddef.h>

typedef struct {
    uint8_t cells[4096];
    int x, y, last_x, last_y;
} Placement;

// Start with a zeroed Placement. Pass decoded short-arc pairs only for op 5.
int placement_draw(Placement *p, unsigned op, int x, int y, uint8_t a, uint8_t b,
                   const uint8_t *arc, size_t pairs);
int placement_events(Placement *p, unsigned tile_count);
int placement_mark(Placement *p, int x, int y);
#endif
