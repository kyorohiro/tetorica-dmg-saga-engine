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
EMSCRIPTEN_KEEPALIVE unsigned rom_bank(void) { return gb.selected_rom_bank; }
EMSCRIPTEN_KEEPALIVE unsigned destination(void) { return gb.cpu_reg.de.reg; }
EMSCRIPTEN_KEEPALIVE unsigned byte_count(void) { return gb.cpu_reg.bc.reg; }
EMSCRIPTEN_KEEPALIVE unsigned input_action(void) { return gb.hram_io[0x8a]; }
EMSCRIPTEN_KEEPALIVE const uint8_t *video_ram(void) { return gb.vram; }
EMSCRIPTEN_KEEPALIVE unsigned source_address(void) { return gb.cpu_reg.hl.reg; }
EMSCRIPTEN_KEEPALIVE uint8_t *scroll_shadow(void) { return &gb.hram_io[0xc1]; }
EMSCRIPTEN_KEEPALIVE const uint8_t *sprite_ram(void) { return gb.oam; }
EMSCRIPTEN_KEEPALIVE unsigned dma_page(void) { return gb.hram_io[0x46]; }
EMSCRIPTEN_KEEPALIVE uint8_t *display_mode(void) { return &gb.hram_io[0x96]; }
EMSCRIPTEN_KEEPALIVE uint8_t *lcd_registers(void) { return &gb.hram_io[0x40]; }
