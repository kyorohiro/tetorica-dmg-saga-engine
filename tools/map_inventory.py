"""Static inventory of Japanese Rev 0 map references. No text or graphics."""
import argparse
from collections import Counter
from pathlib import Path

from tools.inspect_rom import BANK, inspect


def placement(bank, address):
    """Return the candidate list start and row count, or None when disabled."""
    def byte(pos):
        if not 0x4000 <= pos < 0x8000:
            raise ValueError(f'Outside bank 07 at {pos:X}')
        return bank[pos - 0x4000]

    byte(address)
    flags = byte(address + 3)
    pos = address + (6 if flags & 0x40 else 4)
    pos += 1 + 2 * byte(pos)
    if not flags & 0x80:
        return None
    for _ in range(6):
        pos += 1
        if byte(pos - 1) == 0xff:
            break
    start = pos
    while byte(pos) != 0xff:
        pos += 6
    return start, (pos - start) // 6


def destinations(bank):
    if len(bank) != BANK:
        raise ValueError('Expected one complete bank')
    for kind, base, count in [(5, 0, 256), (6, 1024, 255)]:
        for number in range(count):
            offset = base + number * 4
            address = int.from_bytes(bank[offset:offset+2], 'little')
            yield kind, number, address


def inventory(data, verbose=False):
    if not inspect(data)['baseline']:
        raise ValueError('Expected the documented Japanese Rev 0 baseline')
    bank = data[7*BANK:8*BANK]
    entries = list(destinations(bank))
    refs = Counter(address for _, _, address in entries)
    maps = {addr: placement(bank, addr) for addr in sorted(refs)}
    if verbose:
        for kind, number, addr in entries:
            item = maps[addr]
            detail = 'disabled' if item is None else f'{item[0]:04X} rows={item[1]}'
            print(f'{kind:02X} {number:02X} map={addr:04X} candidates={detail}')
    lists = [item for item in maps.values() if item is not None]
    return dict(destinations=len(entries), headers=len(refs),
                shared_headers=sum(n > 1 for n in refs.values()),
                enabled_headers=len(lists), rows_per_header_total=sum(n for _, n in lists),
                max_rows=max((n for _, n in lists), default=0))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('rom', type=Path)
    parser.add_argument('--list', action='store_true')
    args = parser.parse_args()
    print(inventory(args.rom.read_bytes(), args.list))
