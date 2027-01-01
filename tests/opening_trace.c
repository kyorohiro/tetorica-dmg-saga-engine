// Test-only stepping interface for the same core as Game.
#include "../tools/reference.c"

EMSCRIPTEN_KEEPALIVE void begin_frame(unsigned buttons) {
    gb.direct.joypad = ~buttons;
    gb.gb_frame = false;
}
EMSCRIPTEN_KEEPALIVE int step(void) {
    if (gb.gb_frame) return -1;
    int pc = gb.cpu_reg.pc.reg;
    __gb_step_cpu(&gb);
    return pc;
}
EMSCRIPTEN_KEEPALIVE unsigned input_flags(void) { return gb.hram_io[0x89]; }
