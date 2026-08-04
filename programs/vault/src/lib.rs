use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer as SystemTransfer};
use anchor_spl::token_2022::spl_token_2022::{
    self,
    extension::{BaseStateWithExtensions, StateWithExtensions},
    state::Mint as Token2022Mint,
};
use anchor_spl::token_interface::{
    self, CloseAccount, Mint, TokenAccount, TokenInterface, TransferChecked,
};

declare_id!("FZZw4RRPKjLyizaPsC3drWqEwuhqacktgGRofnqru495");

pub const VAULT_VERSION: u8 = 0;
pub const VAULT_V0_SPACE: usize = 197;
pub const SOL_CUSTODY_V0_SPACE: usize = 41;
pub const MIN_INACTIVITY_PERIOD: i64 = 120;
pub const MAX_INACTIVITY_PERIOD: i64 = 10 * 365 * 24 * 60 * 60;
pub const MIN_GRACE_PERIOD: i64 = 60;
pub const MAX_GRACE_PERIOD: i64 = 365 * 24 * 60 * 60;

#[program]
pub mod vault {
    use super::*;

    pub fn create_vault(
        ctx: Context<CreateSolVault>,
        vault_nonce: u64,
        inactivity_period: i64,
        grace_period: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        validate_schedule_at(now, inactivity_period, grace_period)?;
        init_vault(
            &mut ctx.accounts.vault,
            InitVault {
                owner: ctx.accounts.owner.key(),
                beneficiary: ctx.accounts.beneficiary.key(),
                mint: Pubkey::default(),
                custody: ctx.accounts.custody_authority.key(),
                vault_nonce,
                inactivity_period,
                grace_period,
                now,
                bump: ctx.bumps.vault,
            },
        )?;
        ctx.accounts.custody_authority.vault = ctx.accounts.vault.key();
        ctx.accounts.custody_authority.bump = ctx.bumps.custody_authority;
        Ok(())
    }

    pub fn create_token_vault(
        ctx: Context<CreateTokenVault>,
        vault_nonce: u64,
        inactivity_period: i64,
        grace_period: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        validate_schedule_at(now, inactivity_period, grace_period)?;
        init_vault(
            &mut ctx.accounts.vault,
            InitVault {
                owner: ctx.accounts.owner.key(),
                beneficiary: ctx.accounts.beneficiary.key(),
                mint: ctx.accounts.mint.key(),
                custody: ctx.accounts.custody.key(),
                vault_nonce,
                inactivity_period,
                grace_period,
                now,
                bump: ctx.bumps.vault,
            },
        )
    }

    pub fn deposit(ctx: Context<DepositSol>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::ZeroAmount);
        ctx.accounts.vault.assert_open()?;
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                SystemTransfer {
                    from: ctx.accounts.owner.to_account_info(),
                    to: ctx.accounts.custody_authority.to_account_info(),
                },
            ),
            amount,
        )?;
        emit!(Deposited {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key(),
            amount
        });
        Ok(())
    }

    pub fn deposit_token(ctx: Context<DepositToken>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::ZeroAmount);
        ctx.accounts.vault.assert_open()?;
        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.source.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.custody.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        emit!(Deposited {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key(),
            amount
        });
        Ok(())
    }

    pub fn check_in(ctx: Context<OwnerVault>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        reset_timer(&mut ctx.accounts.vault, now)?;
        emit!(CheckedIn {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key(),
            at: now
        });
        Ok(())
    }

    pub fn start_activation(ctx: Context<StartActivation>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let vault = &mut ctx.accounts.vault;
        vault.assert_status(VaultStatus::Active)?;
        let eligible_at = checked_add_i64(vault.last_check_in, vault.inactivity_period)?;
        require!(now >= eligible_at, VaultError::InactivityPeriodNotElapsed);
        vault.status = VaultStatus::Grace;
        vault.activation_started_at = Some(now);
        emit!(ActivationStarted {
            vault: vault.key(),
            starter: ctx.accounts.starter.key(),
            at: now,
            claimable_at: checked_add_i64(now, vault.grace_period)?
        });
        Ok(())
    }

    pub fn cancel_activation(ctx: Context<OwnerVault>) -> Result<()> {
        ctx.accounts.vault.assert_status(VaultStatus::Grace)?;
        let now = Clock::get()?.unix_timestamp;
        reset_timer(&mut ctx.accounts.vault, now)?;
        emit!(ActivationCancelled {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key(),
            at: now
        });
        Ok(())
    }

    pub fn update_beneficiary(ctx: Context<UpdateBeneficiary>) -> Result<()> {
        ctx.accounts.vault.assert_status(VaultStatus::Active)?;
        require!(
            ctx.accounts.new_beneficiary.key() != ctx.accounts.owner.key()
                && ctx.accounts.new_beneficiary.key() != Pubkey::default(),
            VaultError::InvalidBeneficiary
        );
        let now = Clock::get()?.unix_timestamp;
        let old = ctx.accounts.vault.beneficiary;
        ctx.accounts.vault.beneficiary = ctx.accounts.new_beneficiary.key();
        reset_timer(&mut ctx.accounts.vault, now)?;
        emit!(BeneficiaryUpdated {
            vault: ctx.accounts.vault.key(),
            old_beneficiary: old,
            new_beneficiary: ctx.accounts.new_beneficiary.key(),
            at: now
        });
        Ok(())
    }

    pub fn update_schedule(
        ctx: Context<OwnerVault>,
        inactivity_period: i64,
        grace_period: i64,
    ) -> Result<()> {
        ctx.accounts.vault.assert_status(VaultStatus::Active)?;
        let now = Clock::get()?.unix_timestamp;
        validate_schedule_at(now, inactivity_period, grace_period)?;
        ctx.accounts.vault.inactivity_period = inactivity_period;
        ctx.accounts.vault.grace_period = grace_period;
        reset_timer(&mut ctx.accounts.vault, now)?;
        emit!(ScheduleUpdated {
            vault: ctx.accounts.vault.key(),
            inactivity_period,
            grace_period,
            at: now
        });
        Ok(())
    }

    pub fn claim(ctx: Context<ClaimSol>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        ctx.accounts.vault.assert_claimable(now)?;
        let rent = Rent::get()?
            .minimum_balance(ctx.accounts.custody_authority.to_account_info().data_len());
        let amount = ctx
            .accounts
            .custody_authority
            .to_account_info()
            .lamports()
            .checked_sub(rent)
            .ok_or(VaultError::InvalidRentBalance)?;
        require!(amount > 0, VaultError::EmptyVault);
        ctx.accounts.vault.status = VaultStatus::Claimed;
        ctx.accounts.vault.claimed_at = Some(now);
        transfer_owned_lamports(
            &ctx.accounts.custody_authority.to_account_info(),
            &ctx.accounts.beneficiary.to_account_info(),
            amount,
        )?;
        emit!(Claimed {
            vault: ctx.accounts.vault.key(),
            beneficiary: ctx.accounts.beneficiary.key(),
            amount,
            at: now
        });
        Ok(())
    }

    pub fn claim_token(ctx: Context<ClaimToken>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        ctx.accounts.vault.assert_claimable(now)?;
        let amount = ctx.accounts.custody.amount;
        require!(amount > 0, VaultError::EmptyVault);
        ctx.accounts.vault.status = VaultStatus::Claimed;
        ctx.accounts.vault.claimed_at = Some(now);
        transfer_tokens(
            &ctx.accounts.vault,
            &ctx.accounts.custody_authority,
            ctx.bumps.custody_authority,
            &ctx.accounts.custody,
            &ctx.accounts.destination,
            &ctx.accounts.mint,
            &ctx.accounts.token_program,
        )?;
        emit!(Claimed {
            vault: ctx.accounts.vault.key(),
            beneficiary: ctx.accounts.beneficiary.key(),
            amount,
            at: now
        });
        Ok(())
    }

    pub fn close_vault(ctx: Context<CloseSolVault>) -> Result<()> {
        ctx.accounts.vault.assert_cancellable()?;
        let rent = Rent::get()?
            .minimum_balance(ctx.accounts.custody_authority.to_account_info().data_len());
        let rent_refunded = ctx
            .accounts
            .vault
            .to_account_info()
            .lamports()
            .checked_add(rent)
            .ok_or(VaultError::ArithmeticOverflow)?;
        let amount = ctx
            .accounts
            .custody_authority
            .to_account_info()
            .lamports()
            .checked_sub(rent)
            .ok_or(VaultError::InvalidRentBalance)?;
        if amount > 0 {
            transfer_owned_lamports(
                &ctx.accounts.custody_authority.to_account_info(),
                &ctx.accounts.owner.to_account_info(),
                amount,
            )?;
        }
        emit!(VaultCancelled {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key()
        });
        emit!(VaultClosed {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key(),
            asset_mint: Pubkey::default(),
            assets_refunded: amount,
            rent_refunded
        });
        Ok(())
    }

    pub fn close_token_vault(ctx: Context<CloseTokenVault>) -> Result<()> {
        ctx.accounts.vault.assert_cancellable()?;
        let amount = ctx.accounts.custody.amount;
        let rent_refunded = ctx
            .accounts
            .vault
            .to_account_info()
            .lamports()
            .checked_add(ctx.accounts.custody.to_account_info().lamports())
            .ok_or(VaultError::ArithmeticOverflow)?;
        if amount > 0 {
            transfer_tokens(
                &ctx.accounts.vault,
                &ctx.accounts.custody_authority,
                ctx.bumps.custody_authority,
                &ctx.accounts.custody,
                &ctx.accounts.refund,
                &ctx.accounts.mint,
                &ctx.accounts.token_program,
            )?;
        }
        close_token_account(
            &ctx.accounts.vault,
            &ctx.accounts.custody_authority,
            ctx.bumps.custody_authority,
            &ctx.accounts.custody,
            &ctx.accounts.owner,
            &ctx.accounts.token_program,
        )?;
        emit!(VaultCancelled {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key()
        });
        emit!(VaultClosed {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key(),
            asset_mint: ctx.accounts.mint.key(),
            assets_refunded: amount,
            rent_refunded
        });
        Ok(())
    }

    pub fn close_claimed_vault(ctx: Context<CloseClaimedVault>) -> Result<()> {
        ctx.accounts.vault.assert_status(VaultStatus::Claimed)?;
        let custody_info = ctx.accounts.custody_authority.to_account_info();
        let rent = Rent::get()?.minimum_balance(custody_info.data_len());
        let late_assets = custody_info
            .lamports()
            .checked_sub(rent)
            .ok_or(VaultError::InvalidRentBalance)?;
        if late_assets > 0 {
            transfer_owned_lamports(
                &custody_info,
                &ctx.accounts.beneficiary.to_account_info(),
                late_assets,
            )?;
        }
        emit!(ClaimedVaultClosed {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key(),
            asset_mint: Pubkey::default(),
            rent_refunded: ctx
                .accounts
                .vault
                .to_account_info()
                .lamports()
                .checked_add(rent)
                .ok_or(VaultError::ArithmeticOverflow)?,
            late_assets_to_beneficiary: late_assets
        });
        Ok(())
    }

    pub fn close_claimed_token_vault(ctx: Context<CloseClaimedTokenVault>) -> Result<()> {
        ctx.accounts.vault.assert_status(VaultStatus::Claimed)?;
        let late_assets = ctx.accounts.custody.amount;
        let rent_refunded = ctx
            .accounts
            .vault
            .to_account_info()
            .lamports()
            .checked_add(ctx.accounts.custody.to_account_info().lamports())
            .ok_or(VaultError::ArithmeticOverflow)?;
        if late_assets > 0 {
            transfer_tokens(
                &ctx.accounts.vault,
                &ctx.accounts.custody_authority,
                ctx.bumps.custody_authority,
                &ctx.accounts.custody,
                &ctx.accounts.destination,
                &ctx.accounts.mint,
                &ctx.accounts.token_program,
            )?;
        }
        close_token_account(
            &ctx.accounts.vault,
            &ctx.accounts.custody_authority,
            ctx.bumps.custody_authority,
            &ctx.accounts.custody,
            &ctx.accounts.owner,
            &ctx.accounts.token_program,
        )?;
        emit!(ClaimedVaultClosed {
            vault: ctx.accounts.vault.key(),
            owner: ctx.accounts.owner.key(),
            asset_mint: ctx.accounts.mint.key(),
            rent_refunded,
            late_assets_to_beneficiary: late_assets
        });
        Ok(())
    }
}

struct InitVault {
    owner: Pubkey,
    beneficiary: Pubkey,
    mint: Pubkey,
    custody: Pubkey,
    vault_nonce: u64,
    inactivity_period: i64,
    grace_period: i64,
    now: i64,
    bump: u8,
}
fn init_vault(vault: &mut Account<Vault>, p: InitVault) -> Result<()> {
    require!(
        p.owner != p.beneficiary && p.beneficiary != Pubkey::default(),
        VaultError::InvalidBeneficiary
    );
    **vault = Vault {
        version: VAULT_VERSION,
        bump: p.bump,
        status: VaultStatus::Active,
        owner: p.owner,
        beneficiary: p.beneficiary,
        asset_mint: p.mint,
        custody_account: p.custody,
        created_at: p.now,
        last_check_in: p.now,
        inactivity_period: p.inactivity_period,
        grace_period: p.grace_period,
        activation_started_at: None,
        claimed_at: None,
        vault_nonce: p.vault_nonce,
    };
    emit!(VaultCreated {
        vault: vault.key(),
        owner: p.owner,
        beneficiary: p.beneficiary,
        asset_mint: p.mint,
        custody_account: p.custody,
        vault_nonce: p.vault_nonce,
        inactivity_period: p.inactivity_period,
        grace_period: p.grace_period
    });
    Ok(())
}
fn validate_schedule(inactivity: i64, grace: i64) -> Result<()> {
    require!(
        (MIN_INACTIVITY_PERIOD..=MAX_INACTIVITY_PERIOD).contains(&inactivity),
        VaultError::InvalidInactivityPeriod
    );
    require!(
        (MIN_GRACE_PERIOD..=MAX_GRACE_PERIOD).contains(&grace),
        VaultError::InvalidGracePeriod
    );
    checked_add_i64(inactivity, grace)?;
    Ok(())
}
fn validate_schedule_at(now: i64, inactivity: i64, grace: i64) -> Result<()> {
    validate_schedule(inactivity, grace)?;
    let eligible_at = checked_add_i64(now, inactivity)?;
    checked_add_i64(eligible_at, grace)?;
    Ok(())
}
fn validate_supported_mint(mint: &AccountInfo, token_program: &Pubkey) -> Result<()> {
    if *token_program != spl_token_2022::id() {
        return Ok(());
    }
    let data = mint
        .try_borrow_data()
        .map_err(|_| error!(VaultError::InvalidTokenMint))?;
    let mint = StateWithExtensions::<Token2022Mint>::unpack(&data)
        .map_err(|_| error!(VaultError::InvalidTokenMint))?;
    let extensions = mint
        .get_extension_types()
        .map_err(|_| error!(VaultError::InvalidTokenMint))?;
    require!(extensions.is_empty(), VaultError::UnsupportedTokenExtension);
    Ok(())
}
fn is_supported_mint(mint: &AccountInfo, token_program: &Pubkey) -> Result<bool> {
    validate_supported_mint(mint, token_program)?;
    Ok(true)
}
fn reset_timer(vault: &mut Account<Vault>, now: i64) -> Result<()> {
    vault.assert_open()?;
    vault.status = VaultStatus::Active;
    vault.last_check_in = now;
    vault.activation_started_at = None;
    Ok(())
}
fn checked_add_i64(a: i64, b: i64) -> Result<i64> {
    a.checked_add(b)
        .ok_or(error!(VaultError::ArithmeticOverflow))
}
fn transfer_owned_lamports(from: &AccountInfo, to: &AccountInfo, amount: u64) -> Result<()> {
    **from.try_borrow_mut_lamports()? = from
        .lamports()
        .checked_sub(amount)
        .ok_or(VaultError::ArithmeticOverflow)?;
    **to.try_borrow_mut_lamports()? = to
        .lamports()
        .checked_add(amount)
        .ok_or(VaultError::ArithmeticOverflow)?;
    Ok(())
}
fn transfer_tokens<'info>(
    vault: &Account<'info, Vault>,
    custody_authority: &UncheckedAccount<'info>,
    authority_bump: u8,
    from: &InterfaceAccount<'info, TokenAccount>,
    to: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    program: &Interface<'info, TokenInterface>,
) -> Result<()> {
    let vault_key = vault.key();
    let bump = [authority_bump];
    let signer: &[&[u8]] = &[b"authority", vault_key.as_ref(), &bump];
    token_interface::transfer_checked(
        CpiContext::new_with_signer(
            program.to_account_info(),
            TransferChecked {
                from: from.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: custody_authority.to_account_info(),
            },
            &[signer],
        ),
        from.amount,
        mint.decimals,
    )
}
fn close_token_account<'info>(
    vault: &Account<'info, Vault>,
    custody_authority: &UncheckedAccount<'info>,
    authority_bump: u8,
    custody: &InterfaceAccount<'info, TokenAccount>,
    owner: &Signer<'info>,
    program: &Interface<'info, TokenInterface>,
) -> Result<()> {
    let vault_key = vault.key();
    let bump = [authority_bump];
    let signer: &[&[u8]] = &[b"authority", vault_key.as_ref(), &bump];
    token_interface::close_account(CpiContext::new_with_signer(
        program.to_account_info(),
        CloseAccount {
            account: custody.to_account_info(),
            destination: owner.to_account_info(),
            authority: custody_authority.to_account_info(),
        },
        &[signer],
    ))
}

#[account]
pub struct Vault {
    pub version: u8,
    pub bump: u8,
    pub status: VaultStatus,
    pub owner: Pubkey,
    pub beneficiary: Pubkey,
    pub asset_mint: Pubkey,
    pub custody_account: Pubkey,
    pub created_at: i64,
    pub last_check_in: i64,
    pub inactivity_period: i64,
    pub grace_period: i64,
    pub activation_started_at: Option<i64>,
    pub claimed_at: Option<i64>,
    pub vault_nonce: u64,
}
impl Vault {
    pub const SPACE: usize = VAULT_V0_SPACE;
    fn assert_status(&self, status: VaultStatus) -> Result<()> {
        require!(
            self.version == VAULT_VERSION,
            VaultError::UnsupportedVersion
        );
        require!(self.status == status, VaultError::InvalidStatus);
        Ok(())
    }
    fn assert_open(&self) -> Result<()> {
        require!(
            self.version == VAULT_VERSION,
            VaultError::UnsupportedVersion
        );
        require!(
            matches!(self.status, VaultStatus::Active | VaultStatus::Grace),
            VaultError::InvalidStatus
        );
        Ok(())
    }
    fn assert_cancellable(&self) -> Result<()> {
        require!(
            self.version == VAULT_VERSION,
            VaultError::UnsupportedVersion
        );
        require!(
            self.status != VaultStatus::Claimed,
            VaultError::AlreadyClaimed
        );
        require!(
            matches!(self.status, VaultStatus::Active | VaultStatus::Grace),
            VaultError::InvalidStatus
        );
        Ok(())
    }
    fn assert_claimable(&self, now: i64) -> Result<()> {
        require!(
            self.version == VAULT_VERSION,
            VaultError::UnsupportedVersion
        );
        require!(
            self.status != VaultStatus::Claimed,
            VaultError::AlreadyClaimed
        );
        self.assert_status(VaultStatus::Grace)?;
        let started = self
            .activation_started_at
            .ok_or(VaultError::ActivationNotStarted)?;
        require!(
            now >= checked_add_i64(started, self.grace_period)?,
            VaultError::GracePeriodNotElapsed
        );
        Ok(())
    }
}
#[account]
pub struct SolCustody {
    pub vault: Pubkey,
    pub bump: u8,
}
impl SolCustody {
    pub const SPACE: usize = SOL_CUSTODY_V0_SPACE;
}
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, InitSpace)]
pub enum VaultStatus {
    Active,
    Grace,
    Claimed,
}

#[derive(Accounts)]
#[instruction(vault_nonce: u64)]
pub struct CreateSolVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    /// CHECK: identity only
    pub beneficiary: UncheckedAccount<'info>,
    #[account(init, payer=owner, space=Vault::SPACE, seeds=[b"vault", owner.key().as_ref(), &vault_nonce.to_le_bytes()], bump)]
    pub vault: Account<'info, Vault>,
    #[account(init, payer=owner, space=SolCustody::SPACE, seeds=[b"authority", vault.key().as_ref()], bump)]
    pub custody_authority: Account<'info, SolCustody>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
#[instruction(vault_nonce: u64)]
pub struct CreateTokenVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    /// CHECK: identity only
    pub beneficiary: UncheckedAccount<'info>,
    #[account(mint::token_program=token_program, constraint=is_supported_mint(&mint.to_account_info(), &token_program.key())?)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(init, payer=owner, space=Vault::SPACE, seeds=[b"vault", owner.key().as_ref(), &vault_nonce.to_le_bytes()], bump)]
    pub vault: Account<'info, Vault>,
    /// CHECK: canonical signer PDA; seeds are enforced and it holds no data.
    #[account(seeds=[b"authority", vault.key().as_ref()], bump)]
    pub custody_authority: UncheckedAccount<'info>,
    #[account(init, payer=owner, seeds=[b"custody", vault.key().as_ref()], bump, token::mint=mint, token::authority=custody_authority, token::token_program=token_program)]
    pub custody: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
pub struct OwnerVault<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one=owner, seeds=[b"vault", owner.key().as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
}
#[derive(Accounts)]
pub struct UpdateBeneficiary<'info> {
    pub owner: Signer<'info>,
    /// CHECK: identity only
    pub new_beneficiary: UncheckedAccount<'info>,
    #[account(mut, has_one=owner, seeds=[b"vault", owner.key().as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
}
#[derive(Accounts)]
pub struct StartActivation<'info> {
    pub starter: Signer<'info>,
    #[account(mut, seeds=[b"vault", vault.owner.as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
}
#[derive(Accounts)]
pub struct DepositSol<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(has_one=owner, constraint=vault.asset_mint == Pubkey::default() @ VaultError::WrongAsset, seeds=[b"vault", owner.key().as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
    #[account(mut, address=vault.custody_account, has_one=vault, seeds=[b"authority", vault.key().as_ref()], bump=custody_authority.bump)]
    pub custody_authority: Account<'info, SolCustody>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
pub struct DepositToken<'info> {
    pub owner: Signer<'info>,
    #[account(has_one=owner, constraint=vault.asset_mint == mint.key() @ VaultError::WrongAsset, constraint=vault.custody_account == custody.key() @ VaultError::WrongAsset, seeds=[b"vault", owner.key().as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
    #[account(mut, token::mint=mint, token::authority=owner, token::token_program=token_program)]
    pub source: InterfaceAccount<'info, TokenAccount>,
    /// CHECK: canonical signer PDA; seeds are enforced and token authority is checked.
    #[account(seeds=[b"authority", vault.key().as_ref()], bump)]
    pub custody_authority: UncheckedAccount<'info>,
    #[account(mut, seeds=[b"custody", vault.key().as_ref()], bump, token::mint=mint, token::authority=custody_authority, token::token_program=token_program)]
    pub custody: InterfaceAccount<'info, TokenAccount>,
    #[account(address=vault.asset_mint, mint::token_program=token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}
#[derive(Accounts)]
pub struct ClaimSol<'info> {
    #[account(mut)]
    pub beneficiary: Signer<'info>,
    #[account(mut, has_one=beneficiary, constraint=vault.asset_mint == Pubkey::default() @ VaultError::WrongAsset, seeds=[b"vault", vault.owner.as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
    #[account(mut, address=vault.custody_account, has_one=vault, seeds=[b"authority", vault.key().as_ref()], bump=custody_authority.bump)]
    pub custody_authority: Account<'info, SolCustody>,
}
#[derive(Accounts)]
pub struct ClaimToken<'info> {
    pub beneficiary: Signer<'info>,
    #[account(mut, has_one=beneficiary, constraint=vault.asset_mint == mint.key() @ VaultError::WrongAsset, constraint=vault.custody_account == custody.key() @ VaultError::WrongAsset, seeds=[b"vault", vault.owner.as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
    /// CHECK: canonical signer PDA; seeds are enforced and token authority is checked.
    #[account(seeds=[b"authority", vault.key().as_ref()], bump)]
    pub custody_authority: UncheckedAccount<'info>,
    #[account(mut, seeds=[b"custody", vault.key().as_ref()], bump, token::mint=mint, token::authority=custody_authority, token::token_program=token_program)]
    pub custody: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint=mint, token::authority=beneficiary, token::token_program=token_program)]
    pub destination: InterfaceAccount<'info, TokenAccount>,
    #[account(address=vault.asset_mint, mint::token_program=token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}
#[derive(Accounts)]
pub struct CloseSolVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, close=owner, has_one=owner, constraint=vault.asset_mint == Pubkey::default() @ VaultError::WrongAsset, seeds=[b"vault", owner.key().as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
    #[account(mut, close=owner, address=vault.custody_account, has_one=vault, seeds=[b"authority", vault.key().as_ref()], bump=custody_authority.bump)]
    pub custody_authority: Account<'info, SolCustody>,
}
#[derive(Accounts)]
pub struct CloseTokenVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, close=owner, has_one=owner, constraint=vault.asset_mint == mint.key() @ VaultError::WrongAsset, constraint=vault.custody_account == custody.key() @ VaultError::WrongAsset, seeds=[b"vault", owner.key().as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
    /// CHECK: canonical signer PDA; seeds are enforced and token authority is checked.
    #[account(seeds=[b"authority", vault.key().as_ref()], bump)]
    pub custody_authority: UncheckedAccount<'info>,
    #[account(mut, seeds=[b"custody", vault.key().as_ref()], bump, token::mint=mint, token::authority=custody_authority, token::token_program=token_program)]
    pub custody: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint=mint, token::authority=owner, token::token_program=token_program)]
    pub refund: InterfaceAccount<'info, TokenAccount>,
    #[account(address=vault.asset_mint, mint::token_program=token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}
#[derive(Accounts)]
pub struct CloseClaimedVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, close=owner, has_one=owner, seeds=[b"vault", owner.key().as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
    /// CHECK: fixed recipient receives only assets sent after the claim.
    #[account(mut, address=vault.beneficiary)]
    pub beneficiary: UncheckedAccount<'info>,
    #[account(mut, close=owner, address=vault.custody_account, has_one=vault, seeds=[b"authority", vault.key().as_ref()], bump=custody_authority.bump)]
    pub custody_authority: Account<'info, SolCustody>,
}
#[derive(Accounts)]
pub struct CloseClaimedTokenVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, close=owner, has_one=owner, constraint=vault.asset_mint == mint.key() @ VaultError::WrongAsset, constraint=vault.custody_account == custody.key() @ VaultError::WrongAsset, seeds=[b"vault", owner.key().as_ref(), &vault.vault_nonce.to_le_bytes()], bump=vault.bump)]
    pub vault: Account<'info, Vault>,
    /// CHECK: canonical signer PDA; seeds are enforced and token authority is checked.
    #[account(seeds=[b"authority", vault.key().as_ref()], bump)]
    pub custody_authority: UncheckedAccount<'info>,
    /// CHECK: identity only; destination authority is checked below.
    #[account(address=vault.beneficiary)]
    pub beneficiary: UncheckedAccount<'info>,
    #[account(mut, seeds=[b"custody", vault.key().as_ref()], bump, token::mint=mint, token::authority=custody_authority, token::token_program=token_program)]
    pub custody: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint=mint, token::authority=beneficiary, token::token_program=token_program)]
    pub destination: InterfaceAccount<'info, TokenAccount>,
    #[account(address=vault.asset_mint, mint::token_program=token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[event]
pub struct VaultCreated {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub beneficiary: Pubkey,
    pub asset_mint: Pubkey,
    pub custody_account: Pubkey,
    pub vault_nonce: u64,
    pub inactivity_period: i64,
    pub grace_period: i64,
}
#[event]
pub struct Deposited {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
}
#[event]
pub struct CheckedIn {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub at: i64,
}
#[event]
pub struct ActivationStarted {
    pub vault: Pubkey,
    pub starter: Pubkey,
    pub at: i64,
    pub claimable_at: i64,
}
#[event]
pub struct ActivationCancelled {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub at: i64,
}
#[event]
pub struct BeneficiaryUpdated {
    pub vault: Pubkey,
    pub old_beneficiary: Pubkey,
    pub new_beneficiary: Pubkey,
    pub at: i64,
}
#[event]
pub struct ScheduleUpdated {
    pub vault: Pubkey,
    pub inactivity_period: i64,
    pub grace_period: i64,
    pub at: i64,
}
#[event]
pub struct Claimed {
    pub vault: Pubkey,
    pub beneficiary: Pubkey,
    pub amount: u64,
    pub at: i64,
}
#[event]
pub struct VaultCancelled {
    pub vault: Pubkey,
    pub owner: Pubkey,
}
#[event]
pub struct VaultClosed {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub asset_mint: Pubkey,
    pub assets_refunded: u64,
    pub rent_refunded: u64,
}
#[event]
pub struct ClaimedVaultClosed {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub asset_mint: Pubkey,
    pub rent_refunded: u64,
    pub late_assets_to_beneficiary: u64,
}

#[error_code]
pub enum VaultError {
    #[msg("amount must be positive")]
    ZeroAmount,
    #[msg("beneficiary must be a non-default address different from owner")]
    InvalidBeneficiary,
    #[msg("inactivity period outside bounds")]
    InvalidInactivityPeriod,
    #[msg("grace period outside bounds")]
    InvalidGracePeriod,
    #[msg("checked arithmetic failed")]
    ArithmeticOverflow,
    #[msg("unsupported vault version")]
    UnsupportedVersion,
    #[msg("invalid vault status")]
    InvalidStatus,
    #[msg("inactivity period has not elapsed")]
    InactivityPeriodNotElapsed,
    #[msg("activation has not started")]
    ActivationNotStarted,
    #[msg("grace period has not elapsed")]
    GracePeriodNotElapsed,
    #[msg("vault has no assets")]
    EmptyVault,
    #[msg("wrong asset type or mint")]
    WrongAsset,
    #[msg("vault was already claimed")]
    AlreadyClaimed,
    #[msg("token custody is not empty")]
    CustodyNotEmpty,
    #[msg("Token-2022 mint extensions are not supported in V0")]
    UnsupportedTokenExtension,
    #[msg("token mint data is invalid")]
    InvalidTokenMint,
    #[msg("custody balance is below its rent reserve")]
    InvalidRentBalance,
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn layout_and_bounds() {
        assert_eq!(Vault::SPACE, VAULT_V0_SPACE);
        assert_eq!(SolCustody::SPACE, SOL_CUSTODY_V0_SPACE);
        assert!(validate_schedule(120, 60).is_ok());
        assert!(validate_schedule(119, 60).is_err());
        assert!(validate_schedule(120, -1).is_err());
    }
    #[test]
    fn overflow_is_rejected() {
        assert!(checked_add_i64(i64::MAX, 1).is_err());
        assert!(validate_schedule_at(i64::MAX, MIN_INACTIVITY_PERIOD, MIN_GRACE_PERIOD).is_err());
    }
}
