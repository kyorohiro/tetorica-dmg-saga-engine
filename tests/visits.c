// Independent reference for the original crossing demo. One line per entry.
#include <stdio.h>

int main(void) {
    int mode, pass = 0;
    while ((mode = getchar()) != EOF) {
        if (mode == 'N') { pass = 0; continue; }
        if (mode != 'A' && mode != 'B') return 1;
        const int before = pass;
        const int actor = mode == 'A' ? (pass ? 2 : 1) : 3;
        const int entry = actor;
        const char *branch = entry == 3 ? (pass ? "1" : "0") : "null";
        const int issue = entry == 1 || (entry == 3 && !pass);
        if (issue) pass = 1;
        printf("[%d,%d,%d,%s,%d,\"%s\"]\n", before, actor, entry, branch, pass,
               issue ? "通行証を発行しました" : "通行証を確認しました");
    }
    return 0;
}
