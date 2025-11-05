import { call, IDL, Principal, query, update, StableBTreeMap, id } from 'azle';
import { CreateCanisterResult, CreateCanisterArgs, UploadChunkResult } from 'azle/canisters/management';
import { UploadChunkRepository } from '../repositories/UploadChunkRepository';
import { hash } from '@dfinity/agent';


// Dimensione massima del chunk (in bytes)
// ICP consiglia chunks di circa 1-2 MB
const CHUNK_SIZE = 1024 * 1024; // 1 MB

// Store per i chunks temporanei
let uploadedChunks: Map<string, {
    chunks: Uint8Array[],
    totalSize: number,
    uploadTimestamp: bigint
}> = new Map();

// Tipo per il risultato dell'upload del chunk
type ChunkHash = {
    hash: Uint8Array
};


type State = {
    createdCanisterId: Principal;
};
let state: State = {
    createdCanisterId: Principal.fromText('aaaaa-aa')
};
export class CompanyRegistryController{


    @update([], CreateCanisterResult)
    async executeCreateCanister(): Promise<CreateCanisterResult> {
        const canisterPrincipal = id();

        const createCanisterResult = await call(
            'aaaaa-aa',
            'create_canister',
            {
                paramIdlTypes: [CreateCanisterArgs],
                returnIdlType: CreateCanisterResult,
                args: [{ settings: [
                        {
                         controllers: [[
                             Principal.fromText('5vntu-gh7mu-cjyl4-se4ev-umz6d-ppizt-6rdrc-e3gci-hurjf-axv7n-kae'),
                             canisterPrincipal
                         ]],
                            compute_allocation: [],
                            memory_allocation: [],
                            freezing_threshold: [],
                            reserved_cycles_limit: []
                        }
                    ], sender_canister_version: [] }],
                payment: 8_692_307_692n
            }
        );
        const canisterId = createCanisterResult.canister_id;

        console.log("Created canister with ID:", canisterId.toText());

        return createCanisterResult;
    }

    @update([IDL.Principal, IDL.Vec(IDL.Nat8)], IDL.Bool)
    async executeInstallCode(
        canisterId: Principal,
        wasmModule: Uint8Array
    ): Promise<boolean> {
        console.log("Installing code on canister:", canisterId.toText());
        const result = await call(
            'aaaaa-aa',
            'install_code', {
            args: [
                {
                    mode: {
                        install: null
                    },
                    canister_id: canisterId,
                    wasm_module: wasmModule,
                    arg: Uint8Array.from([]),
                    sender_canister_version: []
                }
            ],
            payment: 100_000_000_000n
        });

        console.log("Installed code on canister:", canisterId.toText(), "Result:", result);

        return true;
    }

    @update([IDL.Principal, IDL.Nat32,IDL.Vec(IDL.Nat8)], IDL.Text)
    initChunkedUpload(
        targetCanisterId: Principal,
        expectedChunks: number,
        wasmModuleHash: Uint8Array
    ): string {
        const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const chunkRepository = UploadChunkRepository.instance;
        chunkRepository.saveUploadSession(sessionId, targetCanisterId, expectedChunks,wasmModuleHash);

        console.log(`Created upload session ${sessionId} for ${expectedChunks} chunks`);
        return sessionId;
    }

    @update([IDL.Text, IDL.Nat32, IDL.Vec(IDL.Nat8)], IDL.Bool)
    async uploadChunk(
        sessionId: string,
        chunkIndex: number,
        chunkData: Uint8Array
    ): Promise<boolean> {
        const chunkRepository = UploadChunkRepository.instance;
        const session = chunkRepository.getUploadSession(sessionId);

        if (!session) {
            throw new Error(`Session ${sessionId} not found`);
        }

        console.log(`Uploading chunk ${chunkIndex + 1}/${session.expectedChunks}, size: ${chunkData.length}`);

        try {
            // Chiama upload_chunk sul management canister
            const result = await call(
                Principal.fromText('aaaaa-aa'),
                'upload_chunk',
                {
                    paramIdlTypes: [
                        IDL.Record({
                            canister_id: IDL.Principal,
                            chunk: IDL.Vec(IDL.Nat8)
                        })
                    ],
                    returnIdlType: UploadChunkResult,
                    args: [{
                        canister_id: session.canisterId,
                        chunk: Array.from(chunkData)
                    }],
                    payment: 50_000_000_000n
                }
            );

            // Salva solo l'hash, non l'intero oggetto
            const updatedSession = chunkRepository.saveChunkHash(sessionId, chunkIndex, result);
            if (!updatedSession) {
                console.log(`Failed to save chunk hash for chunk ${chunkIndex} in session ${sessionId}`);
            }else{
                console.log(`Chunk ${chunkIndex + 1} uploaded successfully, hash saved`);
                console.log(`Current chunk hashes:`, updatedSession.chunkHashes);
                console.log(`Total chunks saved: ${updatedSession.chunkHashes.filter(h => h !== null).length}/${session.expectedChunks}`);
            }
            return true;
        } catch (error) {
            console.error(`Error uploading chunk ${chunkIndex}: ${error}`);
            throw error;
        }
    }

    @update([IDL.Text, IDL.Vec(IDL.Nat8)], IDL.Bool)
    async finalizeAndInstall(
        sessionId: string,
        arg: Uint8Array = new Uint8Array()
    ): Promise<boolean> {
        const chunkRepository = UploadChunkRepository.instance;
        const session = chunkRepository.getUploadSession(sessionId);

        if (!session) {
            throw new Error(`Session ${sessionId} not found`);
        }

        // Verifica che tutti i chunks siano stati caricati
        if (session.chunkHashes.length !== session.expectedChunks) {
            console.log(`Expected chunks: ${session.expectedChunks}, got: ${session.chunkHashes.length}`);
            throw new Error(
                `Missing chunks: expected ${session.expectedChunks}, got ${session.chunkHashes.length}`
            );
        }

        // console.log('Session,', session)
        // console.log(`Finalizing upload session ${sessionId} with ${session.chunkHashes.length} chunks`);
        // Verifica che non ci siano chunks mancanti
        for (let i = 0; i < session.expectedChunks; i++) {
            // console.log(`Verifying chunk at index ${i}:`, session.chunkHashes[i]);
            if (!session.chunkHashes[i]) {
                throw new Error(`Missing chunk at index ${i}`);
            }
        }

        // console.log(`Installing chunked code with ${session.chunkHashes.length} chunks`);
        // console.log(`Chunk hashes:`, session.chunkHashes);
        const hashList = session.chunkHashes.map(hash => {
            return {
                "hash":new Blob([hash])
            }
        })

        console.log('Hash list', hashList)
        try {
            // Installa il codice usando i chunks
            await call(
                Principal.fromText('aaaaa-aa'),
                'install_chunked_code',
                {
                    paramIdlTypes: [
                        IDL.Record({
                            mode: IDL.Variant({
                                install: IDL.Null,
                                reinstall: IDL.Null,
                                upgrade: IDL.Null
                            }),
                            target_canister: IDL.Principal,
                            store_canister: IDL.Opt(IDL.Principal),
                            chunk_hashes_list: IDL.Vec(IDL.Vec(IDL.Nat8)),
                            wasm_module_hash: IDL.Vec(IDL.Nat8),
                            arg: IDL.Vec(IDL.Nat8),
                            sender_canister_version: IDL.Opt(IDL.Nat64)
                        })
                    ],
                    returnIdlType: IDL.Null,
                    args: [{
                        mode: { install: null },
                        target_canister: session.canisterId,
                        store_canister: [],
                        chunk_hashes_list: hashList,
                        wasm_module_hash: session.wasmModuleHash,
                        arg: Array.from(arg),
                        sender_canister_version: []
                    }],
                    payment: 100_000_000_000n
                }
            );

            console.log(`Code installed successfully on canister ${session.canisterId.toText()}`);

            // Rimuovi la sessione completata
            chunkRepository.removeUploadSession(sessionId);

            return true;

        } catch (error) {
            console.error(`Error installing chunked code: ${error}`);
            throw error;
        }
    }

    @update([IDL.Principal, IDL.Nat], IDL.Bool)
    async depositCycles(
        canisterId: Principal,
        amount: bigint
    ): Promise<boolean> {
        console.log(`Depositing ${amount} cycles to canister ${canisterId.toText()}`);

        try {
            await call(
                Principal.fromText('aaaaa-aa'),
                'deposit_cycles',
                {
                    paramIdlTypes: [
                        IDL.Record({
                            canister_id: IDL.Principal
                        })
                    ],
                    returnIdlType: IDL.Null,
                    args: [{
                        canister_id: canisterId
                    }],
                    payment: amount // I cycles da depositare
                }
            );

            console.log('Cycles deposited successfully');
            return true;
        } catch (error) {
            console.error('Error depositing cycles:', error);
            throw error;
        }
    }


    // @update([IDL.Principal], IDL.Bool)
    // async executeUpdateSettings(canisterId: Principal): Promise<boolean> {
    //     await call(
    //         'aaaaa-aa',
    //         'update_settings',
    //         {
    //             paramIdlTypes: [UpdateSettingsArgs],
    //             args: [
    //                 {
    //                     canister_id: canisterId,
    //                     settings: {
    //                         controllers: [],
    //                         compute_allocation: [1n],
    //                         log_visibility: [],
    //                         memory_allocation: [3_000_000n],
    //                         freezing_threshold: [2_000_000n],
    //                         reserved_cycles_limit: [],
    //                         wasm_memory_limit: []
    //                     },
    //                     sender_canister_version: []
    //                 }
    //             ]
    //         }
    //     );
    //
    //     return true;
    // }


    //
    // @update([IDL.Principal, IDL.Vec(IDL.Nat8)], upload_chunk_result)
    // async executeUploadChunk(
    //     canisterId: Principal,
    //     chunk: Uint8Array
    // ): Promise<upload_chunk_result> {
    //
    //     return await call<[upload_chunk_args], upload_chunk_result>(
    //         'aaaaa-aa',
    //         'upload_chunk',
    //         {
    //             paramIdlTypes: [upload_chunk_args],
    //             returnIdlType: chunk_hash,
    //             args: [
    //                 {
    //                     canister_id: canisterId,
    //                     chunk
    //                 }
    //             ]
    //         }
    //     );
    // }

    // @update([IDL.Principal], IDL.Bool)
    // async executeClearChunkStore(canisterId: Principal): Promise<boolean> {
    //     await call<[clear_chunk_store_args], void>(
    //         'aaaaa-aa',
    //         'clear_chunk_store',
    //         {
    //             paramIdlTypes: [clear_chunk_store_args],
    //             args: [
    //                 {
    //                     canister_id: canisterId
    //                 }
    //             ]
    //         }
    //     );
    //
    //     return true;
    // }

    // @update([IDL.Principal], stored_chunks_result)
    // async getStoredChunks(
    //     canisterId: Principal
    // ): Promise<stored_chunks_result> {
    //     return await call<[stored_chunks_args], stored_chunks_result>(
    //         'aaaaa-aa',
    //         'stored_chunks',
    //         {
    //             paramIdlTypes: [stored_chunks_args],
    //             returnIdlType: stored_chunks_result,
    //             args: [
    //                 {
    //                     canister_id: canisterId
    //                 }
    //             ]
    //         }
    //     );
    // }



    // @update([IDL.Principal, IDL.Vec(chunk_hash), IDL.Vec(IDL.Nat8)], IDL.Bool)
    // async executeInstallChunkedCode(
    //     canisterId: Principal,
    //     chunkHashes: chunk_hash[],
    //     wasmModuleHash: Uint8Array
    // ): Promise<boolean> {
    //     await call<[install_chunked_code_args], void>(
    //         'aaaaa-aa',
    //         'install_chunked_code',
    //         {
    //             paramIdlTypes: [install_chunked_code_args],
    //             args: [
    //                 {
    //                     mode: {
    //                         install: null
    //                     },
    //                     target_canister: canisterId,
    //                     store_canister: [],
    //                     chunk_hashes_list: chunkHashes,
    //                     wasm_module_hash: wasmModuleHash,
    //                     arg: Uint8Array.from([]),
    //                     sender_canister_version: []
    //                 }
    //             ],
    //             payment: 100_000_000_000n
    //         }
    //     );
    //
    //     return true;
    // }

    // @update([IDL.Principal], IDL.Bool)
    // async executeUninstallCode(canisterId: Principal): Promise<boolean> {
    //     await call<[uninstall_code_args], void>('aaaaa-aa', 'uninstall_code', {
    //         paramIdlTypes: [uninstall_code_args],
    //         args: [
    //             {
    //                 canister_id: canisterId,
    //                 sender_canister_version: []
    //             }
    //         ]
    //     });
    //
    //     return true;
    // }

    // @update([IDL.Principal], IDL.Bool)
    // async executeStartCanister(canisterId: Principal): Promise<boolean> {
    //     await call<[start_canister_args], void>('aaaaa-aa', 'start_canister', {
    //         paramIdlTypes: [start_canister_args],
    //         args: [
    //             {
    //                 canister_id: canisterId
    //             }
    //         ]
    //     });
    //
    //     return true;
    // }

    // @update([IDL.Principal], IDL.Bool)
    // async executeStopCanister(canisterId: Principal): Promise<boolean> {
    //     await call<[stop_canister_args], void>('aaaaa-aa', 'stop_canister', {
    //         paramIdlTypes: [stop_canister_args],
    //         args: [
    //             {
    //                 canister_id: canisterId
    //             }
    //         ]
    //     });
    //
    //     return true;
    // }

    // @update([CanisterInfoArgs],CanisterInfoResult)
    // async getCanisterInfo(
    //     args: CanisterInfoArgs
    // ): Promise<CanisterInfoResult> {
    //     return await call(
    //         'aaaaa-aa',
    //         'canister_info',
    //         {
    //             paramIdlTypes: [CanisterInfoArgs],
    //             returnIdlType: CanisterInfoResult,
    //             args: [args]
    //         }
    //     );
    // }
    //
    // @update([CanisterStatusArgs], CanisterStatusResult)
    // async getCanisterStatus(
    //     args: CanisterStatusArgs
    // ): Promise<CanisterStatusResult> {
    //     return await call(
    //         'aaaaa-aa',
    //         'canister_status',
    //         {
    //             paramIdlTypes: [CanisterStatusArgs],
    //             returnIdlType: CanisterStatusResult,
    //             args: [args]
    //         }
    //     );
    // }

    // @update([IDL.Principal], IDL.Bool)
    // async executeDeleteCanister(canisterId: Principal): Promise<boolean> {
    //     await call<[delete_canister_args], void>(
    //         'aaaaa-aa',
    //         'delete_canister',
    //         {
    //             paramIdlTypes: [delete_canister_args],
    //             args: [
    //                 {
    //                     canister_id: canisterId
    //                 }
    //             ]
    //         }
    //     );
    //
    //     return true;
    // }

    // @update([IDL.Principal], IDL.Bool)
    // async executeDepositCycles(canisterId: Principal): Promise<boolean> {
    //     await call<[deposit_cycles_args], void>('aaaaa-aa', 'deposit_cycles', {
    //         paramIdlTypes: [deposit_cycles_args],
    //         args: [
    //             {
    //                 canister_id: canisterId
    //             }
    //         ],
    //         payment: 10_000_000n
    //     });
    //
    //     return true;
    // }

    // @update([], raw_rand_result)
    // async getRawRand(): Promise<Uint8Array> {
    //     return await call<[], Uint8Array>('aaaaa-aa', 'raw_rand', {
    //         returnIdlType: raw_rand_result
    //     });
    // }

    // // TODO we should test this like we test depositCycles
    // @update([], provisional_create_canister_with_cycles_result)
    // async provisionalCreateCanisterWithCycles(): Promise<provisional_create_canister_with_cycles_result> {
    //     return await call<
    //         [provisional_create_canister_with_cycles_args],
    //         provisional_create_canister_with_cycles_result
    //     >('aaaaa-aa', 'provisional_create_canister_with_cycles', {
    //         paramIdlTypes: [provisional_create_canister_with_cycles_args],
    //         returnIdlType: provisional_create_canister_with_cycles_result,
    //         args: [
    //             {
    //                 amount: [],
    //                 settings: [],
    //                 sender_canister_version: [],
    //                 specified_id: []
    //             }
    //         ]
    //     });
    // }

    // // TODO we should test this like we test depositCycles
    // @update([IDL.Principal, IDL.Nat], IDL.Bool)
    // async provisionalTopUpCanister(
    //     canisterId: Principal,
    //     amount: bigint
    // ): Promise<boolean> {
    //     await call<[provisional_top_up_canister_args], void>(
    //         'aaaaa-aa',
    //         'provisional_top_up_canister',
    //         {
    //             paramIdlTypes: [provisional_top_up_canister_args],
    //             args: [
    //                 {
    //                     canister_id: canisterId,
    //                     amount
    //                 }
    //             ]
    //         }
    //     );
    //
    //     return true;
    // }

    // @query([], IDL.Principal)
    // getCreatedCanisterId(): Principal {
    //     return state.createdCanisterId;
    // }


}

// async function createCanister(): Promise<CreateCanisterResult> {
//     console.log("Dio la madonna");
//     return
// }




export default CompanyRegistryController;