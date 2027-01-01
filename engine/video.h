#ifndef TETORICA_FIELD_VIDEO_H
#define TETORICA_FIELD_VIDEO_H
#include <stdint.h>

enum { FIELD_WIDTH = 160, FIELD_HEIGHT = 144 };
typedef struct {
    uint8_t vram[8192], oam[160];
    uint8_t scx, scy, wy;
} FieldVideo;

/* One opaque grayscale byte per pixel, row-major. WX is fixed at 7. */
void field_raster(const FieldVideo *v, uint8_t out[FIELD_WIDTH * FIELD_HEIGHT]);
void field_raster_dmg(const FieldVideo *v, uint8_t *out, int signed_tiles,
                      uint8_t bgp, uint8_t obp0, uint8_t obp1);
#endif
