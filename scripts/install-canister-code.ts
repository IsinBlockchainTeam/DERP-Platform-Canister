import { CompanyCanisterManagement } from '../dist/src';
import { Principal } from '@dfinity/principal';


const main = async () => {
    const companyCanisterManagement = new CompanyCanisterManagement("http://127.0.0.1:4943","bkyz2-fmaaa-aaaaa-qaaaq-cai");


    const installed = await companyCanisterManagement.installCodeOnCanister(Principal.fromText('bw4dl-smaaa-aaaaa-qaacq-cai'),"/Users/gremlich/Documents/DEV/dlterp/dlterp-devenv/DERP-Platform-Canister/wasm-canisters/v1/dlterp_company.wasm");

    console.log("Installed code on new company canister:", installed);
}

main();