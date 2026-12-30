#include <stdio.h>
#include "field.h"
#include "ferry.h"

int main(void) {
    Field s;
    field_start(&world,&s);
    int key;
    while (scanf("%d",&key)==1) {
        if (key==-1) field_start(&world,&s);
        else if (key>=UP && key<=EQUIP_LAST) field_input(&world,&s,(enum Key)key);
        else return 1;
        printf("[%d,%d,%d,%d,%u,%u,%u,%u,%d,%d,%d,%d,[",
               s.map,s.x,s.y,s.facing,s.items,s.flags,s.visits[0],s.visits[1],
               s.paused,s.dialogue,s.script,s.script==NO_SCRIPT?-1:s.pc);
        for (int j=0;j<s.count;j++) {
            Trace t=s.trace[j];
            printf("%s[%d,%d,%d]",j?",":"",t.script,t.pc,t.next);
        }
#ifdef CHECK_BATTLE
        printf("],%d,%d,%d,%d,%d]\n",s.hp,s.enemy,s.turn,s.guard,s.cleared);
#else
        puts("]]");
#endif
    }
    return 0;
}
