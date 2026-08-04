use anchor_lang::{AccountDeserialize, InstructionData, ToAccountMetas};
use anchor_spl::{token::spl_token, token_2022::spl_token_2022};
use solana_program_test::{processor, BanksClientError, ProgramTest, ProgramTestContext};
#[allow(deprecated)]
use solana_sdk::{
    account::Account,
    clock::Clock,
    compute_budget::ComputeBudgetInstruction,
    instruction::{Instruction, InstructionError},
    program_pack::Pack,
    pubkey::Pubkey,
    signature::{Keypair, Signer},
    system_instruction, system_program,
    transaction::{Transaction, TransactionError},
};
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Once,
};
use vault::{Vault, VaultError, VaultStatus};

const SOL: u64 = 1_000_000_000;
const DEPOSIT: u64 = 2_000_000;
static TRANSACTION_NONCE: AtomicU64 = AtomicU64::new(1);
static SBF_OUT_DIR: Once = Once::new();

#[test]
fn localnet_and_devnet_ids_match_the_declared_program_id() {
    let anchor_config = include_str!("../../../Anchor.toml");
    let assignment = format!("vault = \"{}\"", vault::id());
    assert_eq!(anchor_config.matches(&assignment).count(), 2);
}

fn program_test() -> ProgramTest {
    SBF_OUT_DIR.call_once(|| {
        let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let workspace_root = manifest_dir
            .parent()
            .and_then(|path| path.parent())
            .expect("vault crate must be nested under programs/");
        std::env::set_var("SBF_OUT_DIR", workspace_root.join("target/deploy"));
    });
    ProgramTest::new("vault", vault::id(), None)
}

fn token_program_test() -> ProgramTest {
    let mut program = program_test();
    program.prefer_bpf(false);
    program.add_program(
        "spl_token",
        spl_token::id(),
        processor!(spl_token::processor::Processor::process),
    );
    program.add_program(
        "spl_token_2022",
        spl_token_2022::id(),
        processor!(spl_token_2022::processor::Processor::process),
    );
    program
}

fn addresses(owner: &Pubkey, nonce: u64) -> (Pubkey, Pubkey) {
    let (vault, _) = Pubkey::find_program_address(
        &[b"vault", owner.as_ref(), &nonce.to_le_bytes()],
        &vault::id(),
    );
    let (custody, _) = Pubkey::find_program_address(&[b"authority", vault.as_ref()], &vault::id());
    (vault, custody)
}

fn token_addresses(owner: &Pubkey, nonce: u64) -> (Pubkey, Pubkey, Pubkey) {
    let (vault, authority) = addresses(owner, nonce);
    let (custody, _) = Pubkey::find_program_address(&[b"custody", vault.as_ref()], &vault::id());
    (vault, authority, custody)
}

fn create_sol(owner: Pubkey, beneficiary: Pubkey, nonce: u64) -> Instruction {
    let (vault, custody_authority) = addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::CreateSolVault {
            owner,
            beneficiary,
            vault,
            custody_authority,
            system_program: system_program::id(),
        }
        .to_account_metas(None),
        data: vault::instruction::CreateVault {
            vault_nonce: nonce,
            inactivity_period: vault::MIN_INACTIVITY_PERIOD,
            grace_period: vault::MIN_GRACE_PERIOD,
        }
        .data(),
    }
}

fn deposit_sol(owner: Pubkey, nonce: u64, amount: u64) -> Instruction {
    let (vault, custody_authority) = addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::DepositSol {
            owner,
            vault,
            custody_authority,
            system_program: system_program::id(),
        }
        .to_account_metas(None),
        data: vault::instruction::Deposit { amount }.data(),
    }
}

fn start_activation(starter: Pubkey, owner: Pubkey, nonce: u64) -> Instruction {
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::StartActivation {
            starter,
            vault: addresses(&owner, nonce).0,
        }
        .to_account_metas(None),
        data: vault::instruction::StartActivation {}.data(),
    }
}

fn check_in(owner: Pubkey, nonce: u64) -> Instruction {
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::OwnerVault {
            owner,
            vault: addresses(&owner, nonce).0,
        }
        .to_account_metas(None),
        data: vault::instruction::CheckIn {}.data(),
    }
}

fn cancel_activation(owner: Pubkey, nonce: u64) -> Instruction {
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::OwnerVault {
            owner,
            vault: addresses(&owner, nonce).0,
        }
        .to_account_metas(None),
        data: vault::instruction::CancelActivation {}.data(),
    }
}

fn update_beneficiary(owner: Pubkey, nonce: u64, beneficiary: Pubkey) -> Instruction {
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::UpdateBeneficiary {
            owner,
            new_beneficiary: beneficiary,
            vault: addresses(&owner, nonce).0,
        }
        .to_account_metas(None),
        data: vault::instruction::UpdateBeneficiary {}.data(),
    }
}

fn update_schedule(owner: Pubkey, nonce: u64, inactivity: i64, grace: i64) -> Instruction {
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::OwnerVault {
            owner,
            vault: addresses(&owner, nonce).0,
        }
        .to_account_metas(None),
        data: vault::instruction::UpdateSchedule {
            inactivity_period: inactivity,
            grace_period: grace,
        }
        .data(),
    }
}

fn claim_sol(beneficiary: Pubkey, owner: Pubkey, nonce: u64) -> Instruction {
    let (vault, custody_authority) = addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::ClaimSol {
            beneficiary,
            vault,
            custody_authority,
        }
        .to_account_metas(None),
        data: vault::instruction::Claim {}.data(),
    }
}

fn close_sol(owner: Pubkey, nonce: u64) -> Instruction {
    let (vault, custody_authority) = addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::CloseSolVault {
            owner,
            vault,
            custody_authority,
        }
        .to_account_metas(None),
        data: vault::instruction::CloseVault {}.data(),
    }
}

fn close_claimed_sol(owner: Pubkey, beneficiary: Pubkey, nonce: u64) -> Instruction {
    let (vault, custody_authority) = addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::CloseClaimedVault {
            owner,
            vault,
            beneficiary,
            custody_authority,
        }
        .to_account_metas(None),
        data: vault::instruction::CloseClaimedVault {}.data(),
    }
}

fn create_token_vault(
    owner: Pubkey,
    beneficiary: Pubkey,
    mint: Pubkey,
    token_program: Pubkey,
    nonce: u64,
) -> Instruction {
    let (vault, custody_authority, custody) = token_addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::CreateTokenVault {
            owner,
            beneficiary,
            mint,
            vault,
            custody_authority,
            custody,
            token_program,
            system_program: system_program::id(),
        }
        .to_account_metas(None),
        data: vault::instruction::CreateTokenVault {
            vault_nonce: nonce,
            inactivity_period: vault::MIN_INACTIVITY_PERIOD,
            grace_period: vault::MIN_GRACE_PERIOD,
        }
        .data(),
    }
}

fn deposit_token(
    owner: Pubkey,
    mint: Pubkey,
    source: Pubkey,
    token_program: Pubkey,
    nonce: u64,
    amount: u64,
) -> Instruction {
    let (vault, custody_authority, custody) = token_addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::DepositToken {
            owner,
            vault,
            source,
            custody_authority,
            custody,
            mint,
            token_program,
        }
        .to_account_metas(None),
        data: vault::instruction::DepositToken { amount }.data(),
    }
}

fn claim_token(
    owner: Pubkey,
    beneficiary: Pubkey,
    mint: Pubkey,
    destination: Pubkey,
    token_program: Pubkey,
    nonce: u64,
) -> Instruction {
    let (vault, custody_authority, custody) = token_addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::ClaimToken {
            beneficiary,
            vault,
            custody_authority,
            custody,
            destination,
            mint,
            token_program,
        }
        .to_account_metas(None),
        data: vault::instruction::ClaimToken {}.data(),
    }
}

fn close_claimed_token(
    owner: Pubkey,
    beneficiary: Pubkey,
    mint: Pubkey,
    destination: Pubkey,
    token_program: Pubkey,
    nonce: u64,
) -> Instruction {
    let (vault, custody_authority, custody) = token_addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::CloseClaimedTokenVault {
            owner,
            vault,
            custody_authority,
            beneficiary,
            custody,
            destination,
            mint,
            token_program,
        }
        .to_account_metas(None),
        data: vault::instruction::CloseClaimedTokenVault {}.data(),
    }
}

fn close_token_vault(
    owner: Pubkey,
    mint: Pubkey,
    refund: Pubkey,
    token_program: Pubkey,
    nonce: u64,
) -> Instruction {
    let (vault, custody_authority, custody) = token_addresses(&owner, nonce);
    Instruction {
        program_id: vault::id(),
        accounts: vault::accounts::CloseTokenVault {
            owner,
            vault,
            custody_authority,
            custody,
            refund,
            mint,
            token_program,
        }
        .to_account_metas(None),
        data: vault::instruction::CloseTokenVault {}.data(),
    }
}

async fn send(
    context: &mut ProgramTestContext,
    instructions: &[Instruction],
    signers: &[&Keypair],
) -> Result<(), BanksClientError> {
    let blockhash = context.banks_client.get_latest_blockhash().await.unwrap();
    let mut all_signers = vec![&context.payer];
    all_signers.extend_from_slice(signers);
    let mut unique_instructions = vec![ComputeBudgetInstruction::set_compute_unit_price(
        TRANSACTION_NONCE.fetch_add(1, Ordering::Relaxed),
    )];
    unique_instructions.extend_from_slice(instructions);
    let transaction = Transaction::new_signed_with_payer(
        &unique_instructions,
        Some(&context.payer.pubkey()),
        &all_signers,
        blockhash,
    );
    context.banks_client.process_transaction(transaction).await
}

async fn fund(context: &mut ProgramTestContext, recipients: &[&Keypair]) {
    let transfers: Vec<_> = recipients
        .iter()
        .map(|recipient| {
            system_instruction::transfer(&context.payer.pubkey(), &recipient.pubkey(), SOL)
        })
        .collect();
    send(context, &transfers, &[]).await.unwrap();
}

async fn account(context: &mut ProgramTestContext, address: Pubkey) -> Option<Account> {
    context.banks_client.get_account(address).await.unwrap()
}

async fn vault_state(context: &mut ProgramTestContext, address: Pubkey) -> Vault {
    let data = account(context, address).await.unwrap().data;
    Vault::try_deserialize(&mut data.as_slice()).unwrap()
}

async fn balance(context: &mut ProgramTestContext, address: Pubkey) -> u64 {
    account(context, address)
        .await
        .map(|value| value.lamports)
        .unwrap_or_default()
}

async fn create_mint(
    context: &mut ProgramTestContext,
    authority: &Keypair,
    token_program: Pubkey,
    extension: Option<spl_token_2022::extension::ExtensionType>,
) -> Keypair {
    let mint = Keypair::new();
    let mint_len = if token_program == spl_token::id() {
        spl_token::state::Mint::LEN
    } else if let Some(extension) = extension {
        spl_token_2022::extension::ExtensionType::try_calculate_account_len::<
            spl_token_2022::state::Mint,
        >(&[extension])
        .unwrap()
    } else {
        spl_token_2022::state::Mint::LEN
    };
    let rent: solana_sdk::rent::Rent = context.banks_client.get_sysvar().await.unwrap();
    let mut instructions = vec![system_instruction::create_account(
        &context.payer.pubkey(),
        &mint.pubkey(),
        rent.minimum_balance(mint_len),
        mint_len as u64,
        &token_program,
    )];
    if token_program == spl_token_2022::id() {
        match extension {
            Some(spl_token_2022::extension::ExtensionType::MintCloseAuthority) => {
                instructions.push(
                    spl_token_2022::instruction::initialize_mint_close_authority(
                        &token_program,
                        &mint.pubkey(),
                        Some(&authority.pubkey()),
                    )
                    .unwrap(),
                );
            }
            Some(spl_token_2022::extension::ExtensionType::ConfidentialTransferMint) => {
                instructions.push(
                    spl_token_2022::extension::confidential_transfer::instruction::initialize_mint(
                        &token_program,
                        &mint.pubkey(),
                        Some(authority.pubkey()),
                        true,
                        None,
                    )
                    .unwrap(),
                );
            }
            Some(other) => panic!("test mint extension {other:?} is not initialized"),
            None => {}
        }
    }
    instructions.push(if token_program == spl_token::id() {
        spl_token::instruction::initialize_mint2(
            &token_program,
            &mint.pubkey(),
            &authority.pubkey(),
            None,
            6,
        )
        .unwrap()
    } else {
        spl_token_2022::instruction::initialize_mint2(
            &token_program,
            &mint.pubkey(),
            &authority.pubkey(),
            None,
            6,
        )
        .unwrap()
    });
    send(context, &instructions, &[&mint]).await.unwrap();
    mint
}

async fn create_token_account(
    context: &mut ProgramTestContext,
    owner: Pubkey,
    mint: Pubkey,
    token_program: Pubkey,
) -> Keypair {
    let token_account = Keypair::new();
    let account_len = if token_program == spl_token::id() {
        spl_token::state::Account::LEN
    } else {
        spl_token_2022::state::Account::LEN
    };
    let rent: solana_sdk::rent::Rent = context.banks_client.get_sysvar().await.unwrap();
    let instructions = [
        system_instruction::create_account(
            &context.payer.pubkey(),
            &token_account.pubkey(),
            rent.minimum_balance(account_len),
            account_len as u64,
            &token_program,
        ),
        if token_program == spl_token::id() {
            spl_token::instruction::initialize_account3(
                &token_program,
                &token_account.pubkey(),
                &mint,
                &owner,
            )
            .unwrap()
        } else {
            spl_token_2022::instruction::initialize_account3(
                &token_program,
                &token_account.pubkey(),
                &mint,
                &owner,
            )
            .unwrap()
        },
    ];
    send(context, &instructions, &[&token_account])
        .await
        .unwrap();
    token_account
}

async fn mint_tokens(
    context: &mut ProgramTestContext,
    authority: &Keypair,
    mint: Pubkey,
    destination: Pubkey,
    token_program: Pubkey,
    amount: u64,
) {
    let instruction = if token_program == spl_token::id() {
        spl_token::instruction::mint_to_checked(
            &token_program,
            &mint,
            &destination,
            &authority.pubkey(),
            &[],
            amount,
            6,
        )
        .unwrap()
    } else {
        spl_token_2022::instruction::mint_to_checked(
            &token_program,
            &mint,
            &destination,
            &authority.pubkey(),
            &[],
            amount,
            6,
        )
        .unwrap()
    };
    send(context, &[instruction], &[authority]).await.unwrap();
}

fn raw_token_transfer(
    source: Pubkey,
    mint: Pubkey,
    destination: Pubkey,
    authority: Pubkey,
    token_program: Pubkey,
    amount: u64,
) -> Instruction {
    if token_program == spl_token::id() {
        spl_token::instruction::transfer_checked(
            &token_program,
            &source,
            &mint,
            &destination,
            &authority,
            &[],
            amount,
            6,
        )
        .unwrap()
    } else {
        spl_token_2022::instruction::transfer_checked(
            &token_program,
            &source,
            &mint,
            &destination,
            &authority,
            &[],
            amount,
            6,
        )
        .unwrap()
    }
}

async fn token_balance(
    context: &mut ProgramTestContext,
    address: Pubkey,
    token_program: Pubkey,
) -> u64 {
    let data = account(context, address).await.unwrap().data;
    if token_program == spl_token::id() {
        spl_token::state::Account::unpack(&data).unwrap().amount
    } else {
        spl_token_2022::extension::StateWithExtensions::<spl_token_2022::state::Account>::unpack(
            &data,
        )
        .unwrap()
        .base
        .amount
    }
}

async fn clock(context: &mut ProgramTestContext) -> Clock {
    context.banks_client.get_sysvar().await.unwrap()
}

fn set_time(context: &ProgramTestContext, unix_timestamp: i64) {
    let value = Clock {
        unix_timestamp,
        ..Clock::default()
    };
    context.set_sysvar(&value);
}

fn assert_vault_error(result: Result<(), BanksClientError>, expected: VaultError) {
    let expected_code = 6_000 + expected as u32;
    match result {
        Err(BanksClientError::TransactionError(TransactionError::InstructionError(
            _,
            InstructionError::Custom(actual),
        ))) => assert_eq!(actual, expected_code),
        other => panic!("expected vault error {expected_code}, got {other:?}"),
    }
}

#[tokio::test]
async fn sol_lifecycle_boundaries_updates_and_failure_atomicity() {
    let mut context = program_test().start_with_context().await;
    let owner = Keypair::new();
    let beneficiary = Keypair::new();
    let replacement = Keypair::new();
    let starter = Keypair::new();
    fund(
        &mut context,
        &[&owner, &beneficiary, &replacement, &starter],
    )
    .await;
    let nonce = 11;
    let (vault, custody) = addresses(&owner.pubkey(), nonce);

    let invalid_nonce = nonce - 1;
    assert_vault_error(
        send(
            &mut context,
            &[create_sol(owner.pubkey(), owner.pubkey(), invalid_nonce)],
            &[&owner],
        )
        .await,
        VaultError::InvalidBeneficiary,
    );
    let (invalid_vault, invalid_custody) = addresses(&owner.pubkey(), invalid_nonce);
    assert!(account(&mut context, invalid_vault).await.is_none());
    assert!(account(&mut context, invalid_custody).await.is_none());
    let schedule_nonce = nonce - 2;
    let mut invalid_schedule = create_sol(owner.pubkey(), beneficiary.pubkey(), schedule_nonce);
    invalid_schedule.data = vault::instruction::CreateVault {
        vault_nonce: schedule_nonce,
        inactivity_period: vault::MIN_INACTIVITY_PERIOD - 1,
        grace_period: vault::MIN_GRACE_PERIOD,
    }
    .data();
    assert_vault_error(
        send(&mut context, &[invalid_schedule], &[&owner]).await,
        VaultError::InvalidInactivityPeriod,
    );
    let (invalid_vault, invalid_custody) = addresses(&owner.pubkey(), schedule_nonce);
    assert!(account(&mut context, invalid_vault).await.is_none());
    assert!(account(&mut context, invalid_custody).await.is_none());

    // Creation and deposit are separate, duplicate creation is atomic, and zero deposits fail.
    send(
        &mut context,
        &[create_sol(owner.pubkey(), beneficiary.pubkey(), nonce)],
        &[&owner],
    )
    .await
    .unwrap();
    let created = vault_state(&mut context, vault).await;
    assert_eq!(created.status, VaultStatus::Active);
    assert_eq!(created.version, vault::VAULT_VERSION);
    assert_eq!(
        account(&mut context, vault).await.unwrap().data.len(),
        vault::VAULT_V0_SPACE
    );
    assert_eq!(
        account(&mut context, custody).await.unwrap().data.len(),
        vault::SOL_CUSTODY_V0_SPACE
    );
    let custody_rent = balance(&mut context, custody).await;
    let duplicate = send(
        &mut context,
        &[create_sol(owner.pubkey(), beneficiary.pubkey(), nonce)],
        &[&owner],
    )
    .await;
    assert!(duplicate.is_err());
    assert_eq!(balance(&mut context, custody).await, custody_rent);
    assert_vault_error(
        send(
            &mut context,
            &[deposit_sol(owner.pubkey(), nonce, 0)],
            &[&owner],
        )
        .await,
        VaultError::ZeroAmount,
    );
    assert_eq!(balance(&mut context, custody).await, custody_rent);
    send(
        &mut context,
        &[deposit_sol(owner.pubkey(), nonce, DEPOSIT)],
        &[&owner],
    )
    .await
    .unwrap();

    // Updates are owner-only, Active-only, and reset the inactivity boundary.
    let before_update = clock(&mut context).await.unix_timestamp;
    send(
        &mut context,
        &[update_beneficiary(
            owner.pubkey(),
            nonce,
            replacement.pubkey(),
        )],
        &[&owner],
    )
    .await
    .unwrap();
    send(
        &mut context,
        &[update_schedule(
            owner.pubkey(),
            nonce,
            vault::MIN_INACTIVITY_PERIOD,
            vault::MIN_GRACE_PERIOD,
        )],
        &[&owner],
    )
    .await
    .unwrap();
    let updated = vault_state(&mut context, vault).await;
    assert_eq!(updated.beneficiary, replacement.pubkey());
    assert!(updated.last_check_in >= before_update);
    let update_snapshot = account(&mut context, vault).await.unwrap().data;
    assert_vault_error(
        send(
            &mut context,
            &[update_schedule(
                owner.pubkey(),
                nonce,
                vault::MIN_INACTIVITY_PERIOD - 1,
                vault::MIN_GRACE_PERIOD,
            )],
            &[&owner],
        )
        .await,
        VaultError::InvalidInactivityPeriod,
    );
    assert_eq!(
        account(&mut context, vault).await.unwrap().data,
        update_snapshot
    );
    let mut unauthorized = update_schedule(
        starter.pubkey(),
        nonce,
        vault::MIN_INACTIVITY_PERIOD,
        vault::MIN_GRACE_PERIOD,
    );
    unauthorized.accounts[1].pubkey = vault;
    assert!(send(&mut context, &[unauthorized], &[&starter])
        .await
        .is_err());
    assert_eq!(
        account(&mut context, vault).await.unwrap().data,
        update_snapshot
    );

    let eligible_at = updated.last_check_in + updated.inactivity_period;
    set_time(&context, eligible_at - 1);
    let state_before = account(&mut context, vault).await.unwrap().data;
    let balance_before = balance(&mut context, custody).await;
    assert_vault_error(
        send(
            &mut context,
            &[start_activation(starter.pubkey(), owner.pubkey(), nonce)],
            &[&starter],
        )
        .await,
        VaultError::InactivityPeriodNotElapsed,
    );
    assert_eq!(
        account(&mut context, vault).await.unwrap().data,
        state_before
    );
    assert_eq!(balance(&mut context, custody).await, balance_before);

    // Permissionless activation succeeds exactly at the inactivity boundary.
    set_time(&context, eligible_at);
    send(
        &mut context,
        &[start_activation(starter.pubkey(), owner.pubkey(), nonce)],
        &[&starter],
    )
    .await
    .unwrap();
    let grace = vault_state(&mut context, vault).await;
    assert_eq!(grace.status, VaultStatus::Grace);

    // Owner check-in during Grace returns to Active and clears activation state.
    set_time(&context, eligible_at + 1);
    send(&mut context, &[check_in(owner.pubkey(), nonce)], &[&owner])
        .await
        .unwrap();
    let active = vault_state(&mut context, vault).await;
    assert_eq!(active.status, VaultStatus::Active);
    assert_eq!(active.activation_started_at, None);
    assert_eq!(active.last_check_in, eligible_at + 1);

    // A second Grace can be explicitly cancelled by the owner with the same reset semantics.
    set_time(&context, active.last_check_in + active.inactivity_period);
    send(
        &mut context,
        &[start_activation(starter.pubkey(), owner.pubkey(), nonce)],
        &[&starter],
    )
    .await
    .unwrap();
    set_time(
        &context,
        active.last_check_in + active.inactivity_period + 1,
    );
    send(
        &mut context,
        &[cancel_activation(owner.pubkey(), nonce)],
        &[&owner],
    )
    .await
    .unwrap();
    let cancelled = vault_state(&mut context, vault).await;
    assert_eq!(cancelled.status, VaultStatus::Active);
    assert_eq!(cancelled.activation_started_at, None);
}

#[tokio::test]
async fn beneficiary_only_claim_moves_all_spendable_sol_and_replay_fails() {
    let mut context = program_test().start_with_context().await;
    let owner = Keypair::new();
    let beneficiary = Keypair::new();
    let attacker = Keypair::new();
    fund(&mut context, &[&owner, &beneficiary, &attacker]).await;
    let nonce = 22;
    let (vault, custody) = addresses(&owner.pubkey(), nonce);
    send(
        &mut context,
        &[
            create_sol(owner.pubkey(), beneficiary.pubkey(), nonce),
            deposit_sol(owner.pubkey(), nonce, DEPOSIT),
        ],
        &[&owner],
    )
    .await
    .unwrap();
    let active = vault_state(&mut context, vault).await;
    set_time(&context, active.last_check_in + active.inactivity_period);
    send(
        &mut context,
        &[start_activation(attacker.pubkey(), owner.pubkey(), nonce)],
        &[&attacker],
    )
    .await
    .unwrap();
    let grace = vault_state(&mut context, vault).await;
    let claimable_at = grace.activation_started_at.unwrap() + grace.grace_period;

    // One second early and destination substitution both preserve state and value balances.
    set_time(&context, claimable_at - 1);
    let state_before = account(&mut context, vault).await.unwrap().data;
    let custody_before = balance(&mut context, custody).await;
    let beneficiary_before = balance(&mut context, beneficiary.pubkey()).await;
    assert_vault_error(
        send(
            &mut context,
            &[claim_sol(beneficiary.pubkey(), owner.pubkey(), nonce)],
            &[&beneficiary],
        )
        .await,
        VaultError::GracePeriodNotElapsed,
    );
    assert_eq!(
        account(&mut context, vault).await.unwrap().data,
        state_before
    );
    assert_eq!(balance(&mut context, custody).await, custody_before);
    assert_eq!(
        balance(&mut context, beneficiary.pubkey()).await,
        beneficiary_before
    );
    set_time(&context, claimable_at);
    let substituted = send(
        &mut context,
        &[claim_sol(attacker.pubkey(), owner.pubkey(), nonce)],
        &[&attacker],
    )
    .await;
    assert!(substituted.is_err());
    assert_eq!(
        account(&mut context, vault).await.unwrap().data,
        state_before
    );
    assert_eq!(balance(&mut context, custody).await, custody_before);

    // Unsolicited SOL follows the whole-spendable-balance policy.
    let unsolicited = 777_777;
    send(
        &mut context,
        &[system_instruction::transfer(
            &attacker.pubkey(),
            &custody,
            unsolicited,
        )],
        &[&attacker],
    )
    .await
    .unwrap();
    let rent = balance(&mut context, custody).await - DEPOSIT - unsolicited;
    let beneficiary_before_claim = balance(&mut context, beneficiary.pubkey()).await;
    send(
        &mut context,
        &[claim_sol(beneficiary.pubkey(), owner.pubkey(), nonce)],
        &[&beneficiary],
    )
    .await
    .unwrap();
    assert_eq!(balance(&mut context, custody).await, rent);
    assert_eq!(
        balance(&mut context, beneficiary.pubkey()).await,
        beneficiary_before_claim + DEPOSIT + unsolicited
    );
    assert_eq!(
        vault_state(&mut context, vault).await.status,
        VaultStatus::Claimed
    );

    let replay_state = account(&mut context, vault).await.unwrap().data;
    let replay_balance = balance(&mut context, beneficiary.pubkey()).await;
    assert_vault_error(
        send(
            &mut context,
            &[claim_sol(beneficiary.pubkey(), owner.pubkey(), nonce)],
            &[&beneficiary],
        )
        .await,
        VaultError::AlreadyClaimed,
    );
    assert_eq!(
        account(&mut context, vault).await.unwrap().data,
        replay_state
    );
    assert_eq!(
        balance(&mut context, beneficiary.pubkey()).await,
        replay_balance
    );

    // Late unsolicited SOL is swept to the beneficiary; only rent returns to the owner.
    let late = 99_999;
    send(
        &mut context,
        &[system_instruction::transfer(
            &attacker.pubkey(),
            &custody,
            late,
        )],
        &[&attacker],
    )
    .await
    .unwrap();
    let beneficiary_before_close = balance(&mut context, beneficiary.pubkey()).await;
    send(
        &mut context,
        &[close_claimed_sol(
            owner.pubkey(),
            beneficiary.pubkey(),
            nonce,
        )],
        &[&owner],
    )
    .await
    .unwrap();
    assert_eq!(
        balance(&mut context, beneficiary.pubkey()).await,
        beneficiary_before_close + late
    );
    assert!(account(&mut context, vault).await.is_none());
    assert!(account(&mut context, custody).await.is_none());

    // Reusing a closed nonce creates a fresh Active lifecycle; an old claim cannot release it.
    send(
        &mut context,
        &[create_sol(owner.pubkey(), beneficiary.pubkey(), nonce)],
        &[&owner],
    )
    .await
    .unwrap();
    let fresh_state = account(&mut context, vault).await.unwrap().data;
    assert_vault_error(
        send(
            &mut context,
            &[claim_sol(beneficiary.pubkey(), owner.pubkey(), nonce)],
            &[&beneficiary],
        )
        .await,
        VaultError::InvalidStatus,
    );
    assert_eq!(
        account(&mut context, vault).await.unwrap().data,
        fresh_state
    );
}

#[tokio::test]
async fn owner_can_cancel_and_recover_before_claim_and_accounts_cannot_be_substituted() {
    let mut context = program_test().start_with_context().await;
    let owner = Keypair::new();
    let beneficiary = Keypair::new();
    let attacker = Keypair::new();
    fund(&mut context, &[&owner, &beneficiary, &attacker]).await;

    for (nonce, claimable) in [(31, false), (32, true)] {
        let (vault, custody) = addresses(&owner.pubkey(), nonce);
        send(
            &mut context,
            &[
                create_sol(owner.pubkey(), beneficiary.pubkey(), nonce),
                deposit_sol(owner.pubkey(), nonce, DEPOSIT),
            ],
            &[&owner],
        )
        .await
        .unwrap();
        if claimable {
            let active = vault_state(&mut context, vault).await;
            set_time(&context, active.last_check_in + active.inactivity_period);
            send(
                &mut context,
                &[start_activation(attacker.pubkey(), owner.pubkey(), nonce)],
                &[&attacker],
            )
            .await
            .unwrap();
            let grace = vault_state(&mut context, vault).await;
            set_time(
                &context,
                grace.activation_started_at.unwrap() + grace.grace_period,
            );
        }
        send(&mut context, &[close_sol(owner.pubkey(), nonce)], &[&owner])
            .await
            .unwrap();
        assert!(account(&mut context, vault).await.is_none());
        assert!(account(&mut context, custody).await.is_none());
    }

    let empty_nonce = 35;
    let (empty_vault, empty_custody) = addresses(&owner.pubkey(), empty_nonce);
    send(
        &mut context,
        &[create_sol(
            owner.pubkey(),
            beneficiary.pubkey(),
            empty_nonce,
        )],
        &[&owner],
    )
    .await
    .unwrap();
    let empty_active = vault_state(&mut context, empty_vault).await;
    set_time(
        &context,
        empty_active.last_check_in + empty_active.inactivity_period,
    );
    send(
        &mut context,
        &[start_activation(
            attacker.pubkey(),
            owner.pubkey(),
            empty_nonce,
        )],
        &[&attacker],
    )
    .await
    .unwrap();
    let empty_grace = vault_state(&mut context, empty_vault).await;
    set_time(
        &context,
        empty_grace.activation_started_at.unwrap() + empty_grace.grace_period,
    );
    let empty_snapshot = account(&mut context, empty_vault).await.unwrap().data;
    let rent_only = balance(&mut context, empty_custody).await;
    assert_vault_error(
        send(
            &mut context,
            &[claim_sol(beneficiary.pubkey(), owner.pubkey(), empty_nonce)],
            &[&beneficiary],
        )
        .await,
        VaultError::EmptyVault,
    );
    assert_eq!(
        account(&mut context, empty_vault).await.unwrap().data,
        empty_snapshot
    );
    assert_eq!(balance(&mut context, empty_custody).await, rent_only);
    send(
        &mut context,
        &[close_sol(owner.pubkey(), empty_nonce)],
        &[&owner],
    )
    .await
    .unwrap();

    // A custody PDA from a different vault cannot be substituted into deposit or claim.
    let nonce = 33;
    let other_nonce = 34;
    send(
        &mut context,
        &[
            create_sol(owner.pubkey(), beneficiary.pubkey(), nonce),
            create_sol(owner.pubkey(), beneficiary.pubkey(), other_nonce),
        ],
        &[&owner],
    )
    .await
    .unwrap();
    let (vault, custody) = addresses(&owner.pubkey(), nonce);
    let wrong_custody = addresses(&owner.pubkey(), other_nonce).1;
    let mut substituted = deposit_sol(owner.pubkey(), nonce, DEPOSIT);
    substituted.accounts[2].pubkey = wrong_custody;
    assert!(send(&mut context, &[substituted], &[&owner]).await.is_err());
    assert_eq!(
        balance(&mut context, custody).await,
        balance(&mut context, wrong_custody).await
    );
    assert_eq!(
        vault_state(&mut context, vault).await.status,
        VaultStatus::Active
    );

    // Program substitution is rejected before any transfer.
    let before = balance(&mut context, custody).await;
    let mut wrong_program = deposit_sol(owner.pubkey(), nonce, DEPOSIT);
    wrong_program.accounts[3].pubkey = vault::id();
    assert!(send(&mut context, &[wrong_program], &[&owner])
        .await
        .is_err());
    assert_eq!(balance(&mut context, custody).await, before);
}

#[tokio::test]
async fn competing_claims_move_value_exactly_once() {
    let mut context = program_test().start_with_context().await;
    let owner = Keypair::new();
    let beneficiary = Keypair::new();
    let starter = Keypair::new();
    let fee_payer_a = Keypair::new();
    let fee_payer_b = Keypair::new();
    fund(
        &mut context,
        &[&owner, &beneficiary, &starter, &fee_payer_a, &fee_payer_b],
    )
    .await;
    let nonce = 44;
    let (vault, custody) = addresses(&owner.pubkey(), nonce);
    send(
        &mut context,
        &[
            create_sol(owner.pubkey(), beneficiary.pubkey(), nonce),
            deposit_sol(owner.pubkey(), nonce, DEPOSIT),
        ],
        &[&owner],
    )
    .await
    .unwrap();
    let active = vault_state(&mut context, vault).await;
    set_time(&context, active.last_check_in + active.inactivity_period);
    send(
        &mut context,
        &[start_activation(starter.pubkey(), owner.pubkey(), nonce)],
        &[&starter],
    )
    .await
    .unwrap();
    let grace = vault_state(&mut context, vault).await;
    set_time(
        &context,
        grace.activation_started_at.unwrap() + grace.grace_period,
    );

    let instruction = claim_sol(beneficiary.pubkey(), owner.pubkey(), nonce);
    let first_hash = context.banks_client.get_latest_blockhash().await.unwrap();
    let transaction_a = Transaction::new_signed_with_payer(
        std::slice::from_ref(&instruction),
        Some(&fee_payer_a.pubkey()),
        &[&fee_payer_a, &beneficiary],
        first_hash,
    );
    context.warp_to_slot(2).unwrap();
    set_time(
        &context,
        grace.activation_started_at.unwrap() + grace.grace_period,
    );
    let second_hash = context.banks_client.get_latest_blockhash().await.unwrap();
    assert_ne!(first_hash, second_hash);
    let transaction_b = Transaction::new_signed_with_payer(
        &[instruction],
        Some(&fee_payer_b.pubkey()),
        &[&fee_payer_b, &beneficiary],
        second_hash,
    );
    let beneficiary_before = balance(&mut context, beneficiary.pubkey()).await;
    let client_a = context.banks_client.clone();
    let client_b = context.banks_client.clone();
    let (result_a, result_b) = tokio::join!(
        client_a.process_transaction(transaction_a),
        client_b.process_transaction(transaction_b)
    );
    assert_eq!(
        usize::from(result_a.is_ok()) + usize::from(result_b.is_ok()),
        1
    );
    assert!(balance(&mut context, custody).await < DEPOSIT);
    assert_eq!(
        balance(&mut context, beneficiary.pubkey()).await,
        beneficiary_before + DEPOSIT
    );
    assert_eq!(
        vault_state(&mut context, vault).await.status,
        VaultStatus::Claimed
    );
}

#[tokio::test]
async fn spl_and_conventional_token_2022_flow_and_close_safely() {
    let mut context = token_program_test().start_with_context().await;
    let owner = Keypair::new();
    let beneficiary = Keypair::new();
    let starter = Keypair::new();
    fund(&mut context, &[&owner, &beneficiary, &starter]).await;

    for (index, token_program) in [spl_token::id(), spl_token_2022::id()]
        .into_iter()
        .enumerate()
    {
        let nonce = 100 + index as u64;
        let mint = create_mint(&mut context, &owner, token_program, None).await;
        let source =
            create_token_account(&mut context, owner.pubkey(), mint.pubkey(), token_program).await;
        let destination = create_token_account(
            &mut context,
            beneficiary.pubkey(),
            mint.pubkey(),
            token_program,
        )
        .await;
        mint_tokens(
            &mut context,
            &owner,
            mint.pubkey(),
            source.pubkey(),
            token_program,
            DEPOSIT * 2,
        )
        .await;
        send(
            &mut context,
            &[create_token_vault(
                owner.pubkey(),
                beneficiary.pubkey(),
                mint.pubkey(),
                token_program,
                nonce,
            )],
            &[&owner],
        )
        .await
        .unwrap();
        let (vault, _, custody) = token_addresses(&owner.pubkey(), nonce);
        assert_eq!(token_balance(&mut context, custody, token_program).await, 0);
        assert_vault_error(
            send(
                &mut context,
                &[deposit_token(
                    owner.pubkey(),
                    mint.pubkey(),
                    source.pubkey(),
                    token_program,
                    nonce,
                    0,
                )],
                &[&owner],
            )
            .await,
            VaultError::ZeroAmount,
        );
        send(
            &mut context,
            &[deposit_token(
                owner.pubkey(),
                mint.pubkey(),
                source.pubkey(),
                token_program,
                nonce,
                DEPOSIT,
            )],
            &[&owner],
        )
        .await
        .unwrap();
        assert_eq!(
            token_balance(&mut context, custody, token_program).await,
            DEPOSIT
        );

        let active = vault_state(&mut context, vault).await;
        set_time(&context, active.last_check_in + active.inactivity_period);
        send(
            &mut context,
            &[start_activation(starter.pubkey(), owner.pubkey(), nonce)],
            &[&starter],
        )
        .await
        .unwrap();
        let grace = vault_state(&mut context, vault).await;
        set_time(
            &context,
            grace.activation_started_at.unwrap() + grace.grace_period,
        );

        // Destination and token-program substitution fail without state or balance changes.
        let state_before = account(&mut context, vault).await.unwrap().data;
        let wrong_destination = claim_token(
            owner.pubkey(),
            beneficiary.pubkey(),
            mint.pubkey(),
            source.pubkey(),
            token_program,
            nonce,
        );
        assert!(send(&mut context, &[wrong_destination], &[&beneficiary])
            .await
            .is_err());
        assert_eq!(
            account(&mut context, vault).await.unwrap().data,
            state_before
        );
        assert_eq!(
            token_balance(&mut context, custody, token_program).await,
            DEPOSIT
        );

        let mut wrong_program = claim_token(
            owner.pubkey(),
            beneficiary.pubkey(),
            mint.pubkey(),
            destination.pubkey(),
            token_program,
            nonce,
        );
        let token_program_index = wrong_program.accounts.len() - 1;
        wrong_program.accounts[token_program_index].pubkey = system_program::id();
        assert!(send(&mut context, &[wrong_program], &[&beneficiary])
            .await
            .is_err());
        assert_eq!(
            token_balance(&mut context, custody, token_program).await,
            DEPOSIT
        );

        send(
            &mut context,
            &[claim_token(
                owner.pubkey(),
                beneficiary.pubkey(),
                mint.pubkey(),
                destination.pubkey(),
                token_program,
                nonce,
            )],
            &[&beneficiary],
        )
        .await
        .unwrap();
        assert_eq!(token_balance(&mut context, custody, token_program).await, 0);
        assert_eq!(
            token_balance(&mut context, destination.pubkey(), token_program).await,
            DEPOSIT
        );

        // Tokens sent after claim are not stranded: close sweeps them to the beneficiary.
        let late = 123;
        send(
            &mut context,
            &[raw_token_transfer(
                source.pubkey(),
                mint.pubkey(),
                custody,
                owner.pubkey(),
                token_program,
                late,
            )],
            &[&owner],
        )
        .await
        .unwrap();
        send(
            &mut context,
            &[close_claimed_token(
                owner.pubkey(),
                beneficiary.pubkey(),
                mint.pubkey(),
                destination.pubkey(),
                token_program,
                nonce,
            )],
            &[&owner],
        )
        .await
        .unwrap();
        assert_eq!(
            token_balance(&mut context, destination.pubkey(), token_program).await,
            DEPOSIT + late
        );
        assert!(account(&mut context, vault).await.is_none());
        assert!(account(&mut context, custody).await.is_none());

        // The owner can also cancel a fresh token vault and recover all custody tokens and rent.
        let cancel_nonce = nonce + 10;
        send(
            &mut context,
            &[
                create_token_vault(
                    owner.pubkey(),
                    beneficiary.pubkey(),
                    mint.pubkey(),
                    token_program,
                    cancel_nonce,
                ),
                deposit_token(
                    owner.pubkey(),
                    mint.pubkey(),
                    source.pubkey(),
                    token_program,
                    cancel_nonce,
                    late,
                ),
            ],
            &[&owner],
        )
        .await
        .unwrap();
        send(
            &mut context,
            &[close_token_vault(
                owner.pubkey(),
                mint.pubkey(),
                source.pubkey(),
                token_program,
                cancel_nonce,
            )],
            &[&owner],
        )
        .await
        .unwrap();
        let (cancel_vault, _, cancel_custody) = token_addresses(&owner.pubkey(), cancel_nonce);
        assert!(account(&mut context, cancel_vault).await.is_none());
        assert!(account(&mut context, cancel_custody).await.is_none());
    }
}

#[tokio::test]
async fn token_2022_extensions_are_rejected_atomically() {
    let mut context = token_program_test().start_with_context().await;
    let owner = Keypair::new();
    let beneficiary = Keypair::new();
    fund(&mut context, &[&owner, &beneficiary]).await;
    for (index, extension) in [
        spl_token_2022::extension::ExtensionType::MintCloseAuthority,
        spl_token_2022::extension::ExtensionType::ConfidentialTransferMint,
    ]
    .into_iter()
    .enumerate()
    {
        let mint = create_mint(&mut context, &owner, spl_token_2022::id(), Some(extension)).await;
        let nonce = 200 + index as u64;
        let (vault, _, custody) = token_addresses(&owner.pubkey(), nonce);
        assert_vault_error(
            send(
                &mut context,
                &[create_token_vault(
                    owner.pubkey(),
                    beneficiary.pubkey(),
                    mint.pubkey(),
                    spl_token_2022::id(),
                    nonce,
                )],
                &[&owner],
            )
            .await,
            VaultError::UnsupportedTokenExtension,
        );
        assert!(account(&mut context, vault).await.is_none());
        assert!(account(&mut context, custody).await.is_none());
    }
}
