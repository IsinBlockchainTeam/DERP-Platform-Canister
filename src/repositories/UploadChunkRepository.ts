import { Principal, StableBTreeMap } from 'azle';
import { UploadChunkResult } from 'azle/canisters/management';


export class UploadChunkRepository{
    public static _instance: UploadChunkRepository;

    private uploadSessions = StableBTreeMap<string,{
        canisterId: Principal,
        chunkHashes: Uint8Array[],
        expectedChunks: number,
        createdAt: bigint,
        wasmModuleHash: Uint8Array

    }>(1);


    static get instance() {
        if (!UploadChunkRepository._instance) {
            UploadChunkRepository._instance = new UploadChunkRepository();
        }
        return UploadChunkRepository._instance;
    }

    saveUploadSession(sessionId: string, canisterId: Principal, expectedChunks: number,wasmModuleHash: Uint8Array): void {
        this.uploadSessions.insert(sessionId, {
            canisterId,
            chunkHashes: new Array(expectedChunks).fill(new Uint8Array()),
            expectedChunks,
            createdAt: BigInt(Date.now()),
            wasmModuleHash: wasmModuleHash
        });
    }

    getUploadSession(sessionId: string): {
        canisterId: Principal,
        chunkHashes: Uint8Array[],
        expectedChunks: number,
        createdAt: bigint,
        wasmModuleHash: Uint8Array
    } | null {
        return this.uploadSessions.get(sessionId);
    }

    removeUploadSession(sessionId: string): void {
        this.uploadSessions.remove(sessionId);
    }

    saveChunkHash(sessionId: string, chunkIndex: number, uploadChunkResult: UploadChunkResult): {
        canisterId: Principal,
        chunkHashes: Uint8Array[],
        expectedChunks: number,
        createdAt: bigint
    } | null  {
        const session = this.uploadSessions.get(sessionId);
        if (!session) {
            throw new Error(`Upload session with id ${sessionId} not found`);
        }

        if (chunkIndex < 0 || chunkIndex >= session.expectedChunks) {
            throw new Error(`Chunk index ${chunkIndex} out of bounds for session ${sessionId}`);
        }
        let  hashArray;
        if ((uploadChunkResult.hash as any)['__uint8array__']) {
            hashArray = (uploadChunkResult.hash as any)['__uint8array__'];
        } else if (Array.isArray(uploadChunkResult.hash)) {
            hashArray = uploadChunkResult.hash;
        } else {
            hashArray = Array.from(uploadChunkResult.hash);
        }
        session.chunkHashes[chunkIndex] = hashArray;
        this.uploadSessions.insert(sessionId, session);

        return this.getUploadSession(sessionId);
    }

}