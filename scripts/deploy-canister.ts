import { CompanyCanisterManagement } from '../dist/src';


const main = async () => {
    const companyCanisterManagement = new CompanyCanisterManagement("http://127.0.0.1:4943","bkyz2-fmaaa-aaaaa-qaaaq-cai");

    const result = await companyCanisterManagement.deployCompanyCanister();

    console.log("Deployed new company canister:", result);
    console.log("Deployed new company canister with ID:", result.canister_id.toText());
}

main();