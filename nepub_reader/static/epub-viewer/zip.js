export class ZipReader {
    #blob;
    #entries;
    #normalized;
    #found = new Map();
    constructor(blob, entries) {
        this.#blob = blob;
        this.#entries = entries;
        this.#normalized = new Map([...entries].map(([name, entry]) => [normalize(name), entry]));
    }
    static async open(blob) {
        const tail = await view(blob, Math.max(0, blob.size - 22 - 0xffff), blob.size);
        let eocd = tail.byteLength - 22;
        while (eocd >= 0 && tail.getUint32(eocd, true) !== 0x06054b50)
            eocd--;
        if (eocd < 0)
            throw new Error('Not a ZIP file');
        const count = tail.getUint16(eocd + 10, true);
        const cdSize = tail.getUint32(eocd + 12, true);
        const cdOffset = tail.getUint32(eocd + 16, true);
        const cd = await view(blob, cdOffset, cdOffset + cdSize);
        const decoder = new TextDecoder();
        const entries = new Map();
        for (let i = 0, p = 0; i < count; i++) {
            if (cd.getUint32(p, true) !== 0x02014b50)
                throw new Error('Broken ZIP central directory');
            const nameLength = cd.getUint16(p + 28, true);
            const name = decoder.decode(new Uint8Array(cd.buffer, p + 46, nameLength));
            entries.set(name, {
                method: cd.getUint16(p + 10, true),
                compressedSize: cd.getUint32(p + 20, true),
                size: cd.getUint32(p + 24, true),
                offset: cd.getUint32(p + 42, true),
            });
            p += 46 + nameLength + cd.getUint16(p + 30, true) + cd.getUint16(p + 32, true);
        }
        return new ZipReader(blob, entries);
    }
    has(name) {
        return !!this.#entry(name);
    }
    size(name) {
        return this.#entry(name)?.size ?? 0;
    }
    #entry(name) {
        const entry = this.#entries.get(name);
        if (entry)
            return entry;
        if (!this.#found.has(name))
            this.#found.set(name, this.#normalized.get(normalize(name)));
        return this.#found.get(name);
    }
    async read(name, type = '') {
        const entry = this.#entry(name);
        if (!entry)
            throw new Error(`Not found in ZIP: ${name}`);
        const header = await view(this.#blob, entry.offset, entry.offset + 30);
        if (header.getUint32(0, true) !== 0x04034b50)
            throw new Error(`Broken ZIP entry: ${name}`);
        const start = entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
        const data = this.#blob.slice(start, start + entry.compressedSize, type);
        if (entry.method === 0)
            return data;
        if (entry.method === 8) {
            const reader = data.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
            const chunks = [];
            for (let length = 0;;) {
                const { done, value } = await reader.read();
                if (done)
                    break;
                length += value.length;
                if (length > entry.size) {
                    void reader.cancel();
                    throw new Error(`Broken ZIP entry (larger than declared): ${name}`);
                }
                chunks.push(value);
            }
            return new Blob(chunks, { type });
        }
        throw new Error(`Unsupported ZIP compression method ${entry.method}: ${name}`);
    }
}
const normalize = (name) => name.replaceAll('\\', '/').normalize('NFC');
async function view(blob, start, end) {
    return new DataView(await blob.slice(start, end).arrayBuffer());
}
//# sourceMappingURL=zip.js.map