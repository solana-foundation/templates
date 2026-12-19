use anchor_lang::{AccountDeserialize, InstructionData};
use litesvm::LiteSVM;
use solana_sdk::{
    instruction::{AccountMeta, Instruction},
    pubkey::Pubkey,
    signature::Keypair,
    signer::Signer,
    transaction::Transaction,
};

fn program_id() -> Pubkey {
    Pubkey::new_from_array(crate::ID.to_bytes())
}

fn execute(
    svm: &mut LiteSVM,
    payer: &Keypair,
    additional_signers: &[&Keypair],
    instruction: Instruction,
) -> Result<(), String> {
    svm.expire_blockhash();
    let mut signers = vec![payer];
    signers.extend_from_slice(additional_signers);
    let transaction = Transaction::new_signed_with_payer(
        &[instruction],
        Some(&payer.pubkey()),
        &signers,
        svm.latest_blockhash(),
    );
    svm.send_transaction(transaction)
        .map(|_| ())
        .map_err(|error| format!("{error:?}"))
}

struct Airdrop {
    svm: LiteSVM,
    authority: Keypair,
    recipients: [Keypair; 2],
    amounts: [u64; 2],
    leaves: [[u8; 32]; 2],
    state: Pubkey,
}

impl Airdrop {
    fn new() -> Self {
        let mut svm = LiteSVM::new();
        svm.add_program(
            program_id(),
            include_bytes!("../../../target/deploy/solana_distributor.so"),
        )
        .unwrap();
        let authority = Keypair::new();
        let recipients = [Keypair::new(), Keypair::new()];
        let amounts = [100_000_000u64, 200_000_000u64];
        for wallet in [&authority, &recipients[0], &recipients[1]] {
            svm.airdrop(&wallet.pubkey(), 10_000_000_000).unwrap();
        }
        let leaves = std::array::from_fn(|index| {
            let mut data = recipients[index].pubkey().to_bytes().to_vec();
            data.extend_from_slice(&amounts[index].to_le_bytes());
            data.push(0);
            solana_keccak_hasher::hash(&data).to_bytes()
        });
        let root = solana_keccak_hasher::hashv(&[&leaves[0], &leaves[1]]).to_bytes();
        let (state, _) = Pubkey::find_program_address(&[b"merkle_tree"], &program_id());
        let initialize = Instruction {
            program_id: program_id(),
            accounts: vec![
                AccountMeta::new(state, false),
                AccountMeta::new(authority.pubkey(), true),
                AccountMeta::new_readonly(anchor_lang::system_program::ID, false),
            ],
            data: crate::instruction::InitializeAirdrop {
                merkle_root: root,
                amount: amounts.iter().sum(),
            }
            .data(),
        };
        execute(&mut svm, &authority, &[], initialize).unwrap();
        Self {
            svm,
            authority,
            recipients,
            amounts,
            leaves,
            state,
        }
    }

    fn data(&self) -> crate::AirdropState {
        let account = self.svm.get_account(&self.state).unwrap();
        crate::AirdropState::try_deserialize(&mut account.data.as_slice()).unwrap()
    }

    fn claim_address(&self, index: usize) -> Pubkey {
        Pubkey::find_program_address(
            &[
                b"claim",
                self.state.as_ref(),
                self.recipients[index].pubkey().as_ref(),
            ],
            &program_id(),
        )
        .0
    }

    fn claim(
        &mut self,
        index: usize,
        amount: u64,
        proof: Vec<[u8; 32]>,
        leaf_index: u64,
    ) -> Result<(), String> {
        let instruction = Instruction {
            program_id: program_id(),
            accounts: vec![
                AccountMeta::new(self.state, false),
                AccountMeta::new(self.claim_address(index), false),
                AccountMeta::new(self.recipients[index].pubkey(), true),
                AccountMeta::new_readonly(anchor_lang::system_program::ID, false),
            ],
            data: crate::instruction::ClaimAirdrop {
                amount,
                proof,
                leaf_index,
            }
            .data(),
        };
        execute(
            &mut self.svm,
            &self.authority,
            &[&self.recipients[index]],
            instruction,
        )
    }

    fn claim_valid(&mut self, index: usize) {
        self.claim(
            index,
            self.amounts[index],
            vec![self.leaves[1 - index]],
            index as u64,
        )
        .unwrap();
    }

    fn update(&mut self, authority: &Keypair, root: [u8; 32], amount: u64) -> Result<(), String> {
        let instruction = Instruction {
            program_id: program_id(),
            accounts: vec![
                AccountMeta::new(self.state, false),
                AccountMeta::new(authority.pubkey(), true),
                AccountMeta::new_readonly(anchor_lang::system_program::ID, false),
            ],
            data: crate::instruction::UpdateMerkleRoot {
                new_merkle_root: root,
                additional_amount: amount,
            }
            .data(),
        };
        execute(&mut self.svm, authority, &[], instruction)
    }
}

#[test]
fn program_is_sbpf_v3() {
    let bytes = include_bytes!("../../../target/deploy/solana_distributor.so");
    assert_eq!(&bytes[..4], b"\x7fELF");
    assert_eq!(bytes[4], 2);
    assert_eq!(bytes[5], 1);
    assert_eq!(
        u32::from_le_bytes(bytes[48..52].try_into().unwrap()),
        3,
        "Program must be compiled for SBPFv3"
    );
}

#[test]
fn claims_pay_both_recipients_and_preserve_vault_rent() {
    let mut airdrop = Airdrop::new();
    let initial_vault = airdrop.svm.get_balance(&airdrop.state).unwrap();
    assert_eq!(airdrop.data().airdrop_amount, 300_000_000);
    assert_eq!(
        airdrop.data().authority.to_bytes(),
        airdrop.authority.pubkey().to_bytes()
    );
    for index in 0..2 {
        let before = airdrop
            .svm
            .get_balance(&airdrop.recipients[index].pubkey())
            .unwrap();
        airdrop.claim_valid(index);
        let receipt = airdrop
            .svm
            .get_account(&airdrop.claim_address(index))
            .unwrap();
        let after = airdrop
            .svm
            .get_balance(&airdrop.recipients[index].pubkey())
            .unwrap();
        assert_eq!(after - before, airdrop.amounts[index] - receipt.lamports);
        assert_eq!(receipt.owner, program_id());
        assert_eq!(receipt.data.len(), 8);
    }
    assert_eq!(airdrop.data().amount_claimed, 300_000_000);
    assert_eq!(
        airdrop.svm.get_balance(&airdrop.state).unwrap(),
        initial_vault - 300_000_000
    );
}

#[test]
fn a_second_claim_cannot_transfer_again() {
    let mut airdrop = Airdrop::new();
    airdrop.claim_valid(0);
    let before = airdrop
        .svm
        .get_balance(&airdrop.recipients[0].pubkey())
        .unwrap();
    assert!(airdrop
        .claim(0, airdrop.amounts[0], vec![airdrop.leaves[1]], 0)
        .is_err());
    assert_eq!(
        airdrop
            .svm
            .get_balance(&airdrop.recipients[0].pubkey())
            .unwrap(),
        before
    );
    assert_eq!(airdrop.data().amount_claimed, airdrop.amounts[0]);
}

fn assert_rejected_claim(amount: u64, proof: Option<[u8; 32]>, index: u64) {
    let mut airdrop = Airdrop::new();
    let vault_before = airdrop.svm.get_balance(&airdrop.state).unwrap();
    let recipient_before = airdrop
        .svm
        .get_balance(&airdrop.recipients[0].pubkey())
        .unwrap();
    let sibling = proof.unwrap_or(airdrop.leaves[1]);
    let error = airdrop.claim(0, amount, vec![sibling], index).unwrap_err();
    assert!(error.contains("InvalidProof"), "{error}");
    assert_eq!(airdrop.data().amount_claimed, 0);
    assert_eq!(
        airdrop.svm.get_balance(&airdrop.state).unwrap(),
        vault_before
    );
    assert_eq!(
        airdrop
            .svm
            .get_balance(&airdrop.recipients[0].pubkey())
            .unwrap(),
        recipient_before
    );
    assert!(airdrop.svm.get_account(&airdrop.claim_address(0)).is_none());
}

#[test]
fn wrong_sibling_is_rejected_without_state_changes() {
    assert_rejected_claim(100_000_000, Some([0; 32]), 0);
}

#[test]
fn altered_amount_is_rejected_without_state_changes() {
    assert_rejected_claim(100_000_001, None, 0);
}

#[test]
fn wrong_leaf_index_is_rejected_without_state_changes() {
    assert_rejected_claim(100_000_000, None, 1);
}

#[test]
fn unauthorized_root_update_is_rejected() {
    let mut airdrop = Airdrop::new();
    let outsider = Keypair::new();
    airdrop
        .svm
        .airdrop(&outsider.pubkey(), 1_000_000_000)
        .unwrap();
    let root_before = airdrop.data().merkle_root;
    let balance_before = airdrop.svm.get_balance(&airdrop.state).unwrap();
    let error = airdrop.update(&outsider, [9; 32], 10_000_000).unwrap_err();
    assert!(error.contains("Unauthorized"), "{error}");
    assert_eq!(airdrop.data().merkle_root, root_before);
    assert_eq!(
        airdrop.svm.get_balance(&airdrop.state).unwrap(),
        balance_before
    );
}

#[test]
fn authority_can_update_root_and_add_funding_after_a_claim() {
    let mut airdrop = Airdrop::new();
    airdrop.claim_valid(0);
    let before = airdrop.svm.get_balance(&airdrop.state).unwrap();
    let authority = airdrop.authority.insecure_clone();
    airdrop.update(&authority, [7; 32], 50_000_000).unwrap();
    assert_eq!(airdrop.data().merkle_root, [7; 32]);
    assert_eq!(airdrop.data().airdrop_amount, 350_000_000);
    assert_eq!(airdrop.data().amount_claimed, 100_000_000);
    assert_eq!(
        airdrop.svm.get_balance(&airdrop.state).unwrap(),
        before + 50_000_000
    );
}
