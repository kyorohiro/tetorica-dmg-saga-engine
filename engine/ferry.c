/* Standalone renderer for validated field maps. */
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

enum { MAX_SCRIPTS=32, TERRAIN_SIZE=13*65, HOUSE_SIZE=1+32*8, TOWER_SIZE=1+48*8 };
#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
// Validated by project.mjs before transfer. No pointers cross the JS boundary.
enum { MAP_HEADER=5+6*MAX_ACTORS, MAP_SIZE=MAP_HEADER+160 };
static uint8_t project[6+MAX_MAPS*MAP_SIZE+MAX_SCRIPTS*64*4+64*70+TERRAIN_SIZE+HOUSE_SIZE+2*TOWER_SIZE+MAX_MAPS*MAX_ACTORS*4*64+13*64+COMBAT_SIZE];
static const char *grid[MAX_MAPS][10];
static Map maps[MAX_MAPS];
static Instruction code[MAX_SCRIPTS][64];
static const Instruction *scripts[MAX_SCRIPTS];
static const uint8_t *messages[64];
static World world;

EMSCRIPTEN_KEEPALIVE uint8_t *ferry_data(unsigned size) {
    return size==sizeof project ? project : NULL;
}

EMSCRIPTEN_KEEPALIVE void ferry_configure(void) {
    world=(World){maps,scripts,project[0],project[1],project[2],project[3],project[4],project[5],project+sizeof project-(COMBAT_SIZE)};
    const uint8_t *p=project+6;
    for(int i=0;i<MAX_MAPS;i++,p+=MAP_SIZE){
        maps[i]=(Map){grid[i],16,10,p[0],p[1],p[2],p[3],p[4],{{0}}};
        for(int j=0;j<MAX_ACTORS;j++){
            const uint8_t *a=p+5+j*6;
            maps[i].actors[j]=(Actor){a[0],a[1],a[2],a[3],a[4],a[5]};
        }
        for(int y=0;y<10;y++) grid[i][y]=(const char *)(p+MAP_HEADER+y*16);
    }
    for(int i=0;i<MAX_SCRIPTS;i++){
        scripts[i]=code[i];
        for(int j=0;j<64;j++,p+=4)
            code[i][j]=(Instruction){(enum Opcode)p[0],p[1],p[2],p[3]};
    }
    for(int i=0;i<64;i++,p+=70) messages[i]=p;
}
#endif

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
    if(used>=256) abort();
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
#ifdef __EMSCRIPTEN__
    const uint8_t *terrain_art=project+6+MAX_MAPS*MAP_SIZE+MAX_SCRIPTS*64*4+64*70;
#endif
    const uint8_t *custom[128]={0};
    for(int i=0;i<TERRAIN_SIZE;i+=65)
        if(terrain_art[i] && terrain_art[i]<128) custom[terrain_art[i]]=terrain_art+i+1;
    cols=m->width*2;
    for(int y=0;y<m->height;y++) for(int x=0;x<m->width;x++){
        unsigned t=terrain(m,x,y,pass);
        int seed=(7*x+13*y+x*y)%11;
        bool edge=t=='~' && x && terrain(m,x-1,y,pass)!='~';
        if(custom[t]){
            for(int row=0;row<2;row++)
                memcpy(sheet+16*((2*y+row)*cols+2*x),custom[t]+32*row,32);
            continue;
        }
        if(t=='H' || t=='L') t='.';
        paint(x*16,y*16,edge ? shore[seed] : land[t][seed]);
    }
    for(int y=0;y<m->height;y++) for(int x=0;x<m->width;x++){
        char t=m->rows[y][x];
        if((t=='H'||t=='L') && (!x||m->rows[y][x-1]!=t) && (!y||m->rows[y-1][x]!=t))
        {
            const uint8_t *art=terrain_art+TERRAIN_SIZE;
            if(t=='L') art+=HOUSE_SIZE+lit*TOWER_SIZE;
            if(*art){
                int rows=t=='H'?4:6;
                for(int row=0;row<rows;row++)
                    memcpy(sheet+16*((2*y+row)*cols+2*x),art+1+row*64,64);
            } else paint(x*16,y*16,houses[t=='H'?0:1+lit]);
        }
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

static uint8_t ids[17][4], views[MAX_ACTORS][4][4], sign_tiles[2];

static void scene(const Field *s) {
    memset(&video,0,sizeof video);
    video.wy=144;
    used=1;
    background(&world.maps[s->map],field_bridge(&world,s),field_enabled(s,world.lamp));
#ifdef __EMSCRIPTEN__
    const uint8_t *people=world.combat-13*64;
    for(int i=0;i<13;i++) for(int j=0;j<4;j++) ids[i][j]=upload(people+i*64+16*j);
#else
    for(int i=0;i<13;i++) for(int j=0;j<4;j++) ids[i][j]=upload(sprites[i]+16*j);
#endif
    for(int i=0;i<2;i++) sign_tiles[i]=upload(icon+16*i);
    const Map *m=&world.maps[s->map];
    for(int j=0;j<m->count;j++){
        int kind=m->actors[j].kind;
        if(!kind){
#ifdef __EMSCRIPTEN__
            const uint8_t *sheet=people-MAX_MAPS*MAX_ACTORS*4*64+(s->map*MAX_ACTORS+j)*4*64;
#else
            const uint8_t *sheet=portraits[s->map][j];
#endif
            for(int d=0;d<4;d++) for(int k=0;k<4;k++) views[j][d][k]=upload(sheet+d*64+k*16);
            continue;
        }
        int first=13+2*(kind-1);
        for(int i=first;i<first+2;i++) for(int k=0;k<4;k++) ids[i][k]=upload(sprites[i]+16*k);
    }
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

static uint8_t pixels[FIELD_WIDTH*FIELD_HEIGHT];

static void compose(const Field *s,int x,int y,int pose,int progress) {
    const Map *m=&world.maps[s->map];
    video.scx=scroll(x,m->width,FIELD_WIDTH);
    video.scy=scroll(y,m->height,FIELD_HEIGHT);
    memset(video.oam,0,sizeof video.oam);
    for(int i=0;i<4;i++){
        int dx=i%2*8,dy=i/2*8;
        object(i,x+dx,y+dy,ids[1+3*s->facing+pose][i]);
    }
    for(int j=0;j<m->count;j++){
        int slot=4+j*6,nx,ny,px,py;
        Actor actor=m->actors[j];
        field_offset(actor,s->away&(1<<j),&nx,&ny);
        field_offset(actor,(s->away^s->moved)&(1<<j),&px,&py);
        nx=px*(16-progress)+nx*progress;
        ny=py*(16-progress)+ny*progress;
        const uint8_t *tiles=actor.kind ? ids[13+2*(actor.kind-1)+field_enabled(s,actor.open_when)]
            : views[j][s->look[j]?s->look[j]-1:DOWN];
        for(int i=0;i<4;i++) object(slot+i,nx+i%2*8,ny+i/2*8,tiles[i]);
        if(actor.kind) continue;
        object(slot+4,nx+4,ny-11,sign_tiles[0]);
        object(slot+5,nx+4,ny-3,sign_tiles[1]);
    }
    field_raster(&video,pixels);
}

#ifdef __EMSCRIPTEN__
#define API EMSCRIPTEN_KEEPALIVE
#else
#define API static
#endif

static Field game;
static int dx,dy,foot;
static unsigned revision;

API void ferry_reset(void) {
    field_start(&world,&game);
    dx=dy=foot=0;
    scene(&game);
    revision++;
}

API void ferry_input(int key) {
    if(key<UP || key>EQUIP_LAST) return;
    Field before=game;
    field_input(&world,&game,(enum Key)key);
    if(before.map!=game.map || before.items!=game.items || before.flags!=game.flags ||
       before.dialogue || game.dialogue){
        scene(&game);
        revision++;
    }
    dx=game.x-before.x;
    dy=game.y-before.y;
    if(before.map!=game.map || abs(dx)+abs(dy)!=1) dx=dy=0;
    else foot^=1;
}

API const uint8_t *ferry_frame(int progress) {
    if(progress<0 || progress>16) progress=16;
    int pose=(dx||dy) && progress>=2 && progress<14 ? foot+1 : 0;
    compose(&game,game.x*16-dx*(16-progress),game.y*16-dy*(16-progress),pose,progress);
    return pixels;
}

#ifdef __EMSCRIPTEN__
EMSCRIPTEN_KEEPALIVE const uint8_t *ferry_vram(void) { return video.vram; }
EMSCRIPTEN_KEEPALIVE const uint8_t *ferry_oam(void) { return video.oam; }
EMSCRIPTEN_KEEPALIVE const int *ferry_state(void) {
    static int state[16+3*TRACE_SIZE+MAX_MAPS+12+3+MAX_ACTORS+22];
    int *town=state+16+3*TRACE_SIZE+MAX_MAPS+12;
    town[0]=game.phase; town[1]=game.away; town[2]=game.moved;
    memcpy(town+3,game.look,sizeof game.look);
    int trade[]={game.gold,game.wounds,game.service,game.price,game.choice,game.receipt,game.equipped,game.armor,game.xp,game.rng,game.skill_selected,game.skill_spent,game.partner,game.partner_hp,game.target,game.ally_target,game.poison,game.ally_poison,game.recovered,game.ally_xp,game.ally_selected,game.ally_spent};
    memcpy(town+3+MAX_ACTORS,trade,sizeof trade);
    int combat[]={game.hp,game.enemy,game.turn,game.guard,game.cleared,game.foe,
        game.ally_hp,game.ally_guard,game.select_ally,game.medicine,game.stock,game.heal};
    memcpy(state+16+3*TRACE_SIZE+MAX_MAPS,combat,sizeof combat);
    int values[]={game.map,game.x,game.y,game.facing,game.items,game.flags,
        game.paused,game.dialogue,game.script,
        game.script==NO_SCRIPT?-1:game.pc,video.scx,video.scy,video.wy,used,revision,game.count};
    memcpy(state,values,sizeof values);
    for(int i=0;i<MAX_MAPS;i++) state[16+3*TRACE_SIZE+i]=game.visits[i];
    for(int i=0;i<game.count;i++){
        state[16+3*i]=game.trace[i].script;
        state[17+3*i]=game.trace[i].pc;
        state[18+3*i]=game.trace[i].next;
    }
    return state;
}
#else
static void output(int progress) {
    if(!fwrite(ferry_frame(progress),sizeof pixels,1,stdout)) exit(1);
}

int main(int argc,char **argv) {
#ifdef _WIN32
    _setmode(_fileno(stdout),_O_BINARY);
#endif
    bool raw=argc==2 && !strcmp(argv[1],"--frames");
    if(argc!=1 && !raw) return 2;
    ferry_reset();
    int key;
    if(raw) output(16);
    while((key=getchar())!=EOF){
        if(strchr(" \r\n\t",key)) continue;
        const char *keys="udlrapsh", *k=strchr(keys,key);
        if(!k || !key){ fputs("Expected u d l r a p s h\n",stderr); return 2; }
        ferry_input((int)(k-keys));
        if(raw){
            if(dx||dy) for(int i=1;i<16;i++) output(i);
            output(16);
        }
    }
    if(!raw){
        printf("P5\n%d %d\n255\n",FIELD_WIDTH,FIELD_HEIGHT);
        output(16);
    }
    return ferror(stdin) || fflush(stdout) ? 1 : 0;
}
#endif
