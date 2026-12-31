#ifndef FIELD_H
#define FIELD_H
#include <stdbool.h>

enum Opcode { HAS, IF_FLAG, SAY, GIVE, SET, WARP, END, BATTLE, CLEAR, INN, SHOP, BUY, GOODS };
enum Key { UP, DOWN, LEFT, RIGHT, ACTION, PAUSE, STEP, HERB, SKILL, TARGET, REMOVE_ARMOR, UNEQUIP, EQUIP_FIRST, EQUIP_LAST=EQUIP_FIRST+15 };
enum { NO_SCRIPT = -1, TRACE_SIZE = 10, MAX_MAPS = 16, MAX_ACTORS = 6 };
enum { REWARD_OFFSET=12+8*18, XP_OFFSET=REWARD_OFFSET+1+32, GOLD_OFFSET=XP_OFFSET+16,
       ENCOUNTER_OFFSET=GOLD_OFFSET+8, SKILL_OFFSET=ENCOUNTER_OFFSET+2*MAX_MAPS, DROP_OFFSET=SKILL_OFFSET+16, PARTNER_OFFSET=DROP_OFFSET+8, RECOVERY_OFFSET=PARTNER_OFFSET+MAX_MAPS,
       ALLY_OFFSET=RECOVERY_OFFSET+16, SPARK_OFFSET=ALLY_OFFSET+10, COMBAT_SIZE=SPARK_OFFSET+1 };

typedef struct { enum Opcode op; int a,b,c; } Instruction;
typedef struct { int x,y,script,kind,open_when,walk; } Actor;
typedef struct {
    const char **rows;
    int width,height,count,left,right,up,down;
    Actor actors[MAX_ACTORS];
} Map;
typedef struct {
    const Map *maps;
    const Instruction **scripts;
    int map,x,y,facing;
    int bridge,lamp; /* One-based state slots, zero means no binding. */
    const unsigned char *combat;
} World;
typedef struct { int script,pc,next; } Trace;
typedef struct {
    int map,x,y,facing,script,pc;
    bool paused,dialogue,guard,cleared;
    int hp,enemy,turn,foe,partner,partner_hp; /* partner is a one-based enemy slot */
    bool target,ally_target;
    int poison,ally_poison,recovered;
    int ally_hp,medicine,stock,heal; /* heal: 0 none, 1 hero, 2 ally */
    bool ally_guard,select_ally,skill_selected,skill_spent,ally_selected,ally_spent;
    int equipped,armor,gold,xp,ally_xp,wounds,service,price,choice,receipt;
    int phase,away,moved,look[MAX_ACTORS];
    unsigned rng,items,flags,visits[MAX_MAPS];
    Trace trace[TRACE_SIZE];
    int count;
} Field;

static inline bool field_enabled(const Field *s,int slot) {
    return slot && ((s->items|s->flags)&(1u<<(slot-1)));
}
static inline bool field_bridge(const World *w,const Field *s) {
    return !w->bridge || field_enabled(s,w->bridge);
}
void field_offset(Actor a,int away,int *x,int *y);
void field_start(const World *w, Field *s);
void field_input(const World *w, Field *s, enum Key key);
#endif
