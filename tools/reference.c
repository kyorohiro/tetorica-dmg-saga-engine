// Local comparison only. No cartridge data compiled into the module.
#include "peanut_gb.h"
#include <emscripten.h>

static struct gb_s gb;
static uint8_t cartridge[262144], ram[32768], pixels[144][160];

static uint8_t read_rom(struct gb_s *s, uint_fast32_t p) {
    return p < sizeof cartridge ? cartridge[p] : 255;
}
static uint8_t read_ram(struct gb_s *s, uint_fast32_t p) {
    return p < sizeof ram ? ram[p] : 255;
}
static void write_ram(struct gb_s *s, uint_fast32_t p, uint8_t v) {
    if (p < sizeof ram) ram[p] = v;
}
static void fault(struct gb_s *s, enum gb_error_e e, uint16_t pc) {
    __builtin_trap();
}
static void line(struct gb_s *s, const uint8_t *src, uint_fast8_t y) {
    if (y < 144)
        for (unsigned x = 0; x < 160; x++) pixels[y][x] = src[x] & 3;
}
EMSCRIPTEN_KEEPALIVE uint8_t *image(void) { return cartridge; }
EMSCRIPTEN_KEEPALIVE int boot(void) {
    memset(&gb, 0, sizeof gb);
    memset(ram, 255, sizeof ram);
    memset(pixels, 0, sizeof pixels);
    if (gb_init(&gb, read_rom, read_ram, write_ram, fault, NULL)) return 0;
    gb_init_lcd(&gb, line);
    return 1;
}
EMSCRIPTEN_KEEPALIVE uint8_t *frame(unsigned buttons) {
    gb.direct.joypad = ~buttons;
    gb.gb_frame = false;
    for (unsigned i = 0; i < 100000 && !gb.gb_frame; ++i) __gb_step_cpu(&gb);
    return gb.gb_frame ? pixels[0] : NULL;
}
EMSCRIPTEN_KEEPALIVE const uint8_t *work_ram(void) { return gb.wram; }
