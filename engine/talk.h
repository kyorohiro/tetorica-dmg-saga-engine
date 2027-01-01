#ifndef TETORICA_TALK_H
#define TETORICA_TALK_H
#include <stdint.h>

enum TalkPhase { OPENING, TEXT, RELEASE, POLLING, CLOSING, FIELD };
enum TalkEvent { GLYPH=1, WAIT=2, POLL=4, ACCEPT=8, RETURN_FIELD=16 };
typedef struct {
    enum TalkPhase phase;
    unsigned remaining, delay;
} Talk;

int talk_start(Talk *t, unsigned glyphs);
unsigned talk_frame(Talk *t, uint8_t keys, uint8_t speed, uint8_t mask);

typedef struct {
    uint8_t previous, filtered, last_action, repeat, pending;
} OpeningInput;
void opening_input_init(OpeningInput *s);
uint8_t opening_input_sample(OpeningInput *s, uint8_t raw);
int opening_talk_request(OpeningInput *s, uint8_t keys);
int front_speaker(const uint8_t ram[8192]);
typedef struct {
    uint8_t x,y,target_x,target_y;
    int dx,dy;
} NpcStep;
int npc_step_init(NpcStep *s, unsigned x, unsigned y, int dx, int dy);
void npc_step_frame(NpcStep *s, int paused);
/* Returns -1 for no slot or no direction. Updates only random cursors. */
int npc_draw(uint8_t ram[8192], const uint8_t table[256], int *direction_out);
enum NpcDecision { NPC_EXCLUDED, NPC_BUSY, NPC_OUTSIDE, NPC_OCCUPIED, NPC_BLOCKED, NPC_LAYER, NPC_ACCEPTED };
enum NpcDecision npc_request(uint8_t ram[8192], unsigned slot, unsigned dir);
int npc_begin(uint8_t ram[8192], unsigned slot);
void opening_window(uint8_t ram[8192]);
void npc_face_speaker(uint8_t ram[8192], unsigned slot);
typedef struct { uint8_t slot,offset,x,y; } NpcSprite;
uint8_t prepare_sprite_page(uint8_t ram[8192], uint8_t mode);
/* Map slots 1..6 and common slot 7. Banks 03 and 04 are contiguous. */
void transfer_menu_terrain(uint8_t vram[8192],int restore);
int terrain_tiles(unsigned set,const uint8_t lists[2048],const uint8_t bank02[16384],uint8_t out[2048]);
unsigned scroll_terrain_row(uint8_t block[64],unsigned cursor,unsigned speed);
unsigned animate_terrain_row(uint8_t pair[128],unsigned cursor,unsigned mode);
int npc_tiles(const uint8_t *images, unsigned count, const uint8_t banks[32768],
              uint8_t vram[2048]);
void shared_tiles(const uint8_t bank03[16384], uint8_t vram[2048]);
/* Returns party slot or -1 without writing. Image table starts at 0D:6B70. */
int leader_tiles(const uint8_t party[161], const uint8_t images[256],
                 const uint8_t tiles[16384], uint8_t vram[256]);
int leader_render(uint8_t ram[8192], const uint8_t bank[1024]);
void npc_render(uint8_t ram[8192], const uint8_t bank[1024]);
void npc_scroll(uint8_t ram[8192], uint8_t scroll_y, uint8_t scroll_x);
unsigned npc_sprites(uint8_t ram[8192], NpcSprite rows[16]);
void npc_frame(uint8_t ram[8192], const uint8_t table[256]);
typedef struct {
    uint8_t slot,x,y,fixed,direction,pose,image_slot,event,type,bit;
} NpcPlacement;
/* Rev 0 opening only. Slots are numbered from 1 in Files. */
int npc_opening(uint8_t ram[8192], uint8_t div, const uint8_t cells[4096],
                const uint8_t terrain[4096], const uint8_t attr[32],
                const NpcPlacement *actors, unsigned count);
/* offset relative to 9800, strip 0 = view, 1 = row, 2 = column. */
int place_background(uint8_t bg[1024],const uint8_t terrain[4096],uint8_t x,uint8_t y,
                     unsigned offset,unsigned layer,unsigned strip);
typedef struct {
    uint8_t x,y,direction,scy,scx,lcd_y,lcd_x,pending;
    unsigned offset;
} FieldCamera;

FieldCamera field_camera(uint8_t player_x,uint8_t player_y);
int advance_camera(FieldCamera *c,unsigned step,uint8_t bg[1024],const uint8_t terrain[4096],unsigned layer);
typedef struct {
    uint16_t address;
    uint8_t x,y,direction,saved[4],skip_terrain_load;
} FieldPosition;

int field_transfer(FieldPosition *p,unsigned type,unsigned number,const uint8_t destinations[2048]);
typedef struct {
    uint8_t palette,page,dma,destination,npcs;
} NorthExitFrame;
enum NorthRoute { NORTH_OUT, NORTH_BACK, NORTH_REUSE };
int north_exit_frame(enum NorthRoute route, unsigned frame, uint8_t initial_counter, NorthExitFrame *out);
#endif
