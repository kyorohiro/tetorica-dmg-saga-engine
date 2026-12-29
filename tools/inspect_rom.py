"""Read-only GB inventory. No ROM bytes are exported."""
import argparse
import hashlib
import json
from pathlib import Path

BANK = 0x4000
TARGET = '56b3659210b1dde9e2494281bca2c7fc6141cb1828fe4a1d26a30c8740b3a696'


def dispatch_candidates(data):
    """Search bank 00 for the shared-entry pattern documented in FFL2-OPCODES."""
    bank = memoryview(data)[:BANK]
    for start in range(len(bank) - 2 * 78 + 1):
        if bank[start:start+2] != bank[start+28:start+30]:
            continue
        if bank[start+70:start+72] != bank[start+86:start+88]:
            continue
        entries = [int.from_bytes(bank[i:i+2], 'little')
                   for i in range(start, start + 156, 2)]
        if max(entries) < BANK and len(set(entries)) == 76:
            yield {'address': f'{start:04X}', 'slots': len(entries),
                   'distinct': len(set(entries)),
                   'handlers': {f'{i:02X}': f'{entries[i]:04X}' for i in range(0x12, 0x16)}}


def inspect(data):
    if not data or len(data) % BANK:
        raise ValueError('Expected complete 16 KiB banks')
    if data[0x148] > 8 or len(data) != 32768 << data[0x148]:
        raise ValueError('Unexpected ROM size code or length')
    if (-sum(data[0x134:0x14d]) - 25) & 255 != data[0x14d]:
        raise ValueError('Header checksum mismatch')
    checksum = (sum(data[:0x14e]) + sum(data[0x150:])) & 65535
    if checksum != int.from_bytes(data[0x14e:0x150], 'big'):
        raise ValueError('Global checksum mismatch')
    digest = hashlib.sha256(data).hexdigest()
    result = dict(sha256=digest, revision=data[0x14c], region=data[0x14a],
                  cartridge=data[0x147], ram_code=data[0x149], banks=len(data)//BANK,
                  checksum=f'{checksum:04X}', baseline=digest == TARGET)
    if result['baseline']:
        result['dispatch_candidates'] = list(dispatch_candidates(data))
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('files', type=Path, nargs='+')
    for path in parser.parse_args().files:
        try:
            print(json.dumps(dict(file=path.name, **inspect(path.read_bytes())), indent=2))
        except (ValueError, OSError) as error:
            parser.error(f'{path.name}: {error}')
