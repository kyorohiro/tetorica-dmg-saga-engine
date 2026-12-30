#include <stdio.h>
#include "video.h"
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

int main(void)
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
        field_raster(&v, out);
        if (!fwrite(out, sizeof out, 1, stdout)) return 1;
    }
}
