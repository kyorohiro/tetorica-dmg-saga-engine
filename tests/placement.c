#include "../engine/placement.h"
#include <stdio.h>

int main(void) {
    Placement p={0};
    uint8_t cmd[6], arc[510];
    while(1) {
        if(fread(cmd,1,6,stdin)!=6) return 1;
        if(!cmd[0]) break;
        size_t n=cmd[5]*2;
        if(fread(arc,1,n,stdin)!=n ||
           !placement_draw(&p,cmd[0],cmd[1],cmd[2],cmd[3],cmd[4],arc,n/2)) return 2;
    }
    if(!placement_events(&p,cmd[1]) || !placement_mark(&p,cmd[2],cmd[3])) return 3;
    // Opening fixture uses state 00 ranges only.
    for(int i=0;i<cmd[4];i++) {
        uint8_t row[4];
        if(fread(row,1,4,stdin)!=4) return 4;
        if(cmd[5]>=row[2] && cmd[5]<=row[3] && !placement_mark(&p,row[0],row[1])) return 5;
    }
    return fwrite(p.cells,1,4096,stdout)==4096?0:6;
}
