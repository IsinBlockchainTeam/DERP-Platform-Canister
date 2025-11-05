
import { _SERVICE } from "../declarations/dlterp-platform/dlterp-platform.did";
import { createActor } from '../declarations/dlterp-platform';
import { readFileSync } from 'fs';
import { ActorSubclass, HttpAgent } from '@dfinity/agent';
import { Principal } from '@dfinity/principal';
import { hashWasmModule, splitIntoChunks } from './Utility';

const CHUNK_SIZE = 1024 * 1024; // 1 MB per chunk
const MAX_MESSAGE_SIZE = 2 * 1024 * 1024; // 2 MB limite ICP

export class CompanyCanisterManagement{
    private readonly actor: ActorSubclass<_SERVICE>

    constructor(serverAddress: string, canisterId: string, private readonly batchSize: number = 50) {
        const agent = HttpAgent.createSync({ host: serverAddress })
        // TODO: remove in prod, security
        agent.fetchRootKey()
        this.actor = createActor(canisterId, { agent })
    }

    async deployCompanyCanister(){
        const result = await this.actor.executeCreateCanister();
        return result;
    }

    async installCodeOnCanister(canisterId: Principal, wasmPath: string){
        // await this.actor.depositCycles(canisterId, 10_000_000_000n); // 10T cycles

        const wasmModule = readFileSync(wasmPath);
        if (wasmModule.length < MAX_MESSAGE_SIZE - 10000) { // Lascia margine per metadata
            console.log('WASM is small enough for direct install');
            return await this.actor.executeInstallCode(canisterId,Array.from(new Uint8Array(wasmModule)));
        }

        // Altrimenti usa il chunking
        console.log(`WASM size: ${wasmModule.length} bytes, using chunked upload`);

        // Calcola i chunks
        const chunks = splitIntoChunks(wasmModule, CHUNK_SIZE);
        console.log(`Split into ${chunks.length} chunks`);
        const wasmHash = await hashWasmModule(wasmModule);
        try {
            // 1. Inizializza la sessione di upload
            const sessionId = await this.actor.initChunkedUpload(
                canisterId,
                chunks.length,
                wasmHash
            );
            console.log(`Created upload session: ${sessionId}`);

            // 2. Upload di ogni chunk
            for (let i = 0; i < chunks.length; i++) {
                console.log(`Uploading chunk ${i + 1}/${chunks.length}`);
                console.log(`Chunk size: ${chunks[i].length} bytes`);
                console.log('Chunk preview (first 20 bytes):', chunks[i].slice(0, 20));
                const success = await this.actor.uploadChunk(
                    sessionId,
                    i,
                    chunks[i]
                );

                if (!success) {
                    throw new Error(`Failed to upload chunk ${i}`);
                }

            }

            // 3. Finalizza e installa
            console.log('All chunks uploaded, installing code...');
            const installed = await this.actor.finalizeAndInstall(
                sessionId,
                new Uint8Array() // arg vuoto, o passa parametri se necessario
            );

            return installed;

        } catch (error) {
            console.error('Error during chunked upload:', error);
            throw error;
        }

    }

}