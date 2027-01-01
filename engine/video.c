#include "video.h"

static unsigned tile_pixel(const FieldVideo *v, unsigned id, unsigned x, unsigned y)
{
    const uint8_t *row = v->vram + 16 * id + 2 * (y % 8);
    unsigned mask = 0x80u >> (x % 8);
    return (row[0] & mask ? 1u : 0u) + (row[1] & mask ? 2u : 0u);
}

typedef struct { uint8_t x, color, flags; } ObjectPixel;

static void objects(const FieldVideo *v, int y, ObjectPixel line[FIELD_WIDTH])
{
    unsigned count = 0;
    for (int i = 0; i < 40 && count < 10; ++i) {
        const uint8_t *obj = v->oam + 4 * i;
        int row = y + 16 - obj[0];
        if (row < 0 || row >= 8) continue;
        ++count; /* Even transparent or horizontally clipped objects take a slot. */
        if (obj[3] & 0x40) row = 7 - row;
        for (int col = 0; col < 8; ++col) {
            int x = obj[1] - 8 + col;
            if (x < 0 || x >= FIELD_WIDTH) continue;
            /* In OAM order, only a strictly smaller X can displace a winner. */
            if (line[x].color && line[x].x <= obj[1]) continue;
            unsigned color = tile_pixel(v, obj[2], obj[3] & 0x20 ? 7 - col : col, row);
            if (color) line[x] = (ObjectPixel){obj[1], color, obj[3]};
        }
    }
}

void field_raster(const FieldVideo *v, uint8_t out[FIELD_WIDTH * FIELD_HEIGHT])
{
    field_raster_dmg(v, out, 0, 0xe4, 0xe0, 0xe0);
}

void field_raster_dmg(const FieldVideo *v, uint8_t *out, int signed_tiles,
                      uint8_t bgp, uint8_t obp0, uint8_t obp1)
{
    for (int y = 0; y < FIELD_HEIGHT; ++y) {
        ObjectPixel line[FIELD_WIDTH] = {0};
        objects(v, y, line);
        int window = y >= v->wy;
        unsigned sy = window ? y - v->wy : (y + v->scy) % 256;
        const uint8_t *map = v->vram + (window ? 0x1c00 : 0x1800) + 32 * (sy / 8);
        for (int x = 0; x < FIELD_WIDTH; ++x) {
            unsigned sx = window ? x : (x + v->scx) % 256;
            unsigned id = map[sx / 8];
            if (signed_tiles && id < 128) id += 256;
            unsigned raw = tile_pixel(v, id, sx, sy);
            unsigned shade = (bgp >> (2 * raw)) & 3u;
            ObjectPixel obj = line[x];
            if (obj.color && (!raw || !(obj.flags & 0x80)))
                shade = ((obj.flags & 16 ? obp1 : obp0) >> (2 * obj.color)) & 3u;
            *out++ = 255 - 85 * shade;
        }
    }
}
