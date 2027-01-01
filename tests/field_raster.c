#include <stdio.h>
#include "video.h"
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

int main(int argc, char **argv)
{
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    FieldVideo v;
    uint8_t out[FIELD_WIDTH * FIELD_HEIGHT];
    for (;;) {
        int scx = getchar();
        if (scx == EOF) return ferror(stdin) ? 1 : 0;
        v.scx = scx;
        if (!fread(&v.scy, 1, 1, stdin) || !fread(&v.wy, 1, 1, stdin) ||
            !fread(v.vram, sizeof v.vram, 1, stdin) ||
            !fread(v.oam, sizeof v.oam, 1, stdin)) return 1;
        if (argc == 2 && argv[1][0] == 'd') {
            uint8_t regs[4];
            if (fread(regs, 1, 4, stdin) != 4) return 1;
            field_raster_dmg(&v, out, regs[0], regs[1], regs[2], regs[3]);
        } else field_raster(&v, out);
        if (!fwrite(out, sizeof out, 1, stdout)) return 1;
    }
}
