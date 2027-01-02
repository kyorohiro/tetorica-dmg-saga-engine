#include "../engine/placement.h"
#include <stdio.h>

// Stream decoded commands, one map per state vector. Snapshot before later
// operations can paint over a circle, and at the end of every map.
int main(void) {
    uint8_t state[16],cmd[6],arc[510];
    while(fread(state,1,sizeof state,stdin)==sizeof state) {
        Placement p={0};
        int active=1;
        unsigned steps=0;
        for(;;) {
            if(fread(cmd,1,6,stdin)!=6) return 1;
            size_t n=cmd[5]*2;
            if(fread(arc,1,n,stdin)!=n) return 2;
            if(active) steps++;
            if(!cmd[0]) break;
            if(!active) continue;
            if(cmd[0]==10) active=placement_continue(state,cmd[1],cmd[2],cmd[3]);
            else if(!placement_draw(&p,cmd[0],cmd[1],cmd[2],cmd[3],cmd[4],arc,n/2)) return 3;
            if(cmd[0]==5) fwrite(p.cells,1,sizeof p.cells,stdout);
        }
        fwrite(p.cells,1,sizeof p.cells,stdout);
        putchar(steps&255);
        putchar(steps>>8);
    }
    return ferror(stdout);
}
