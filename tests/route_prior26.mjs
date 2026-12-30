// 05:7C 直後の 4FDF (46,24) から 05:9E 直後の 5131 (32,42) まで。
export const route={
  town:'DDLLULLLLLLLLLLLLLLLLLLU',
  face:'UUULUUUUUURUUUUUUUUUUUUU',
  talk:'A',
  leave:'DDDDDDDDDDDDDDDDLDDDDDD',
  north:'DDDDDDRRRRRRRRRRDDDRDDD',
  cross:'D',
  cave:'D'.repeat(13)+'L'.repeat(13)+'U',
  second:'DDDDDDDDDDDDDDDDDRDRRUUURRUUUUURRUUU',
  third:'UUURRUURRRRRRRRRRRRRRRRRRRRRRUU',
  junction:'UULLDLLL',
  detour:'ULLLD',
  south:'D',
  fourth:'DDDDDD'+'R'.repeat(16)+'UUURRUU',
  exit:'ULLLUUURU'
};
export const to5131=Object.values(route);
