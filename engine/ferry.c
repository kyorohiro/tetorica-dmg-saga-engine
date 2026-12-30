/* Standalone renderer for the two trusted ferry maps. */
#include "field.h"
#include "video.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

typedef struct { int x,y,w,h,color; } Rect;
typedef struct { int first,count; } Brush;
#include "ferry.h"

static FieldVideo video;
static uint8_t sheet[32*32*16];
static int cols, used;

static void box(int x,int y,int w,int h,int color) {
    if(x<0 || y<0 || x+w>cols*8 || y+h>256) abort();
    for(int j=y;j<y+h;j++) for(int i=x;i<x+w;i++){
        int p=16*((j/8)*cols+i/8)+2*(j%8);
        unsigned bit=128u>>(i%8);
        for(int plane=0;plane<2;plane++)
            sheet[p+plane]=(sheet[p+plane]&~bit) | ((color>>plane)&1 ? bit : 0);
    }
}

static void paint(int x,int y,Brush brush) {
    for(int i=0;i<brush.count;i++){
        Rect r=strokes[brush.first+i];
        box(x+r.x,y+r.y,r.w,r.h,r.color);
    }
}

static uint8_t upload(const uint8_t *tile) {
    for(int i=0;i<used;i++) if(!memcmp(video.vram+16*i,tile,16)) return i;
    if(used>=256){ fputs("Tile capacity exceeded\n",stderr); exit(1); }
    memcpy(video.vram+16*used,tile,16);
    return used++;
}

static void map_tiles(int base,int rows) {
    for(int y=0;y<rows;y++) for(int x=0;x<cols;x++)
        video.vram[base+y*32+x]=upload(sheet+16*(y*cols+x));
}

static char terrain(const Map *m,int x,int y,bool pass) {
    char t=m->rows[y][x];
    return t=='=' && !pass ? '~' : t;
}

static void background(const Map *m,bool pass,bool lit) {
    cols=m->width*2;
    for(int y=0;y<m->height;y++) for(int x=0;x<m->width;x++){
        unsigned t=terrain(m,x,y,pass);
        int seed=(7*x+13*y+x*y)%11;
        bool edge=t=='~' && x && terrain(m,x-1,y,pass)!='~';
        if(t=='H' || t=='L') t='.';
        paint(x*16,y*16,edge ? shore[seed] : land[t][seed]);
    }
    for(int y=0;y<m->height;y++) for(int x=0;x<m->width;x++){
        char t=m->rows[y][x];
        if((t=='H'||t=='L') && (!x||m->rows[y][x-1]!=t) && (!y||m->rows[y-1][x]!=t))
            paint(x*16,y*16,houses[t=='H'?0:1+lit]);
    }
    map_tiles(0x1800,2*m->height);
}

static void dialogue(const uint8_t *text) {
    cols=20;
    video.wy=100;
    box(0,0,160,48,3);
    box(2,2,156,40,0);
    box(3,3,154,38,3);
    int x=8,y=12;
    for(;*text!=255;text++){
        if(*text==254){ y+=16; x=8; continue; }
        bool mark=*text>=FIRST_MARK;
        for(int r=0;r<8;r++) for(int c=0;c<7;c++)
            if(glyph[*text][r] & (64>>c)) box(x+c-8*mark,y+r-8*mark,1,1,0);
        if(!mark) x+=8;
    }
    for(int i=0;i<4;i++) box(146+i,32+i,7-2*i,1,0);
    map_tiles(0x1c00,6);
}

static uint8_t ids[13][4], sign_tiles[2];

static void scene(const Field *s) {
    memset(&video,0,sizeof video);
    video.wy=144;
    used=1;
    background(&world.maps[s->map],s->items&(1u<<world.bridge_item),s->flags&(1u<<LIGHT_BIT));
    for(int i=0;i<13;i++) for(int j=0;j<4;j++) ids[i][j]=upload(sprites[i]+16*j);
    for(int i=0;i<2;i++) sign_tiles[i]=upload(icon+16*i);
    if(s->dialogue) dialogue(messages[world.scripts[s->script][s->pc-1].a]);
}

static int scroll(int pos,int cells,int view) {
    int start=pos+8-view/2, end=cells*16-view;
    return start<0 || end<0 ? 0 : start>end ? end : start;
}

static void object(int slot,int x,int y,int tile) {
    x-=video.scx;
    y-=video.scy;
    if(x<=-8 || y<=-8 || x>=FIELD_WIDTH || y>=FIELD_HEIGHT) return;
    uint8_t *p=video.oam+slot*4;
    p[0]=y+16; p[1]=x+8; p[2]=tile;
}

static void render(const Field *s,int x,int y,int pose,bool raw) {
    const Map *m=&world.maps[s->map];
    int nx=m->npc_x*16,ny=m->npc_y*16;
    video.scx=scroll(x,m->width,FIELD_WIDTH);
    video.scy=scroll(y,m->height,FIELD_HEIGHT);
    memset(video.oam,0,sizeof video.oam);
    for(int i=0;i<4;i++){
        int dx=i%2*8,dy=i/2*8;
        object(i,x+dx,y+dy,ids[1+3*s->facing+pose][i]);
        object(4+i,nx+dx,ny+dy,ids[0][i]);
    }
    object(8,nx+4,ny-11,sign_tiles[0]);
    object(9,nx+4,ny-3,sign_tiles[1]);
    uint8_t pixels[FIELD_WIDTH*FIELD_HEIGHT];
    field_raster(&video,pixels);
    if(!raw) printf("P5\n%d %d\n255\n",FIELD_WIDTH,FIELD_HEIGHT);
    if(!fwrite(pixels,sizeof pixels,1,stdout)) exit(1);
}

int main(int argc,char **argv) {
#ifdef _WIN32
    _setmode(_fileno(stdout),_O_BINARY);
#endif
    bool raw=argc==2 && !strcmp(argv[1],"--frames");
    if(argc!=1 && !raw) return 2;
    Field s;
    field_start(&world,&s);
    int key,foot=0;
    if(raw){ scene(&s); render(&s,s.x*16,s.y*16,0,true); }
    while((key=getchar())!=EOF){
        if(strchr(" \r\n\t",key)) continue;
        const char *keys="udlraps", *k=strchr(keys,key);
        if(!k || !key){ fputs("Expected u d l r a p s\n",stderr); return 2; }
        Field before=s;
        field_input(&world,&s,(enum Key)(k-keys));
        if(!raw) continue;
        if(before.map!=s.map || before.items!=s.items || before.flags!=s.flags ||
           before.dialogue || s.dialogue) scene(&s);
        int dx=s.x-before.x,dy=s.y-before.y;
        if(before.map==s.map && abs(dx)+abs(dy)==1){
            foot^=1;
            for(int i=1;i<16;i++)
                render(&s,before.x*16+dx*i,before.y*16+dy*i,i>=2 && i<14?1+foot:0,true);
        }
        render(&s,s.x*16,s.y*16,0,true);
    }
    if(!raw){ scene(&s); render(&s,s.x*16,s.y*16,0,false); }
    return ferror(stdin) || fflush(stdout) ? 1 : 0;
}
