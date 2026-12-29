import { sanitizeFilename } from './canvasUtils';
import { throwIfSignalAborted } from './abort';

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

// ZIP32, method 0 (Store). Keep immutable PNG blobs as parts, so only one
// file at a time needs a JS byte buffer and the archive isn't copied again.
export class MiniZip {
  private readonly files: BlobPart[] = [];
  private readonly directory: Blob[] = [];
  private offset = 0;
  private directorySize = 0;

  async add(filename: string, data: Blob, signal?: AbortSignal) {
    throwIfSignalAborted(signal);
    filename = sanitizeFilename(filename);
    const name = new TextEncoder().encode(filename);
    if (name.length > 0xffff) {
      throw new Error('Invalid ZIP filename');
    }
    if (this.directory.length >= 0xffff ||
        this.offset + this.directorySize + 76 + name.length * 2 + data.size + 22 >= 0xffffffff) {
      throw new RangeError('ZIP32 size limit exceeded');
    }
    const crc = crc32(new Uint8Array(await data.arrayBuffer()));
    throwIfSignalAborted(signal);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(12, 0x0021, true); // DOS date 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, data.size, true);
    local.setUint32(22, data.size, true);
    local.setUint16(26, name.length, true);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, this.offset, true);
    const entry = new Blob([central.buffer, name]);
    this.directory.push(entry);
    this.directorySize += entry.size;
    this.files.push(local.buffer, name, data);
    this.offset += 30 + name.length + data.size;
  }

  finish(): Blob {
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, this.directory.length, true);
    end.setUint16(10, this.directory.length, true);
    end.setUint32(12, this.directorySize, true);
    end.setUint32(16, this.offset, true);
    return new Blob([...this.files, ...this.directory, end.buffer], { type: 'application/zip' });
  }
}
