

export const splitIntoChunks = (data: Uint8Array, chunkSize: number): Uint8Array[] => {
    const chunks: Uint8Array[] = [];

    for (let i = 0; i < data.length; i += chunkSize) {
        const end = Math.min(i + chunkSize, data.length);
        chunks.push(data.slice(i, end));
    }

    return chunks;
}

export const hashWasmModule = async (wasmModule: Uint8Array): Promise<Uint8Array> => {
    const hashBuffer = await crypto.subtle.digest('SHA-256', wasmModule);
    return new Uint8Array(hashBuffer);
}