//! Canary keyless vault.
//!
//! A vault is a program account (PDA) with no private key. Bags bought through it
//! live in token accounts owned by its trader PDA (also keyless), so there is no seed phrase to phish
//! and nothing for a wallet drainer to sign away.
//!
//! The rules the program enforces:
//! * Buying pays USDC from the owner's wallet and lands the tokens in the vault.
//! * Selling happens inside the vault, and the USDC can only go to the vault's
//!   "home" address.
//! * Withdrawing tokens can only go to the home address.
//! * Changing home needs the owner's signature plus either the rescue phrase
//!   (a hash preimage, so quantum-safe) or a 72 hour wait that the phrase can cancel.
//!
//! Trades go to Raydium LaunchLab through CPI. The vault signs as the trader, and
//! the program pins which token accounts LaunchLab may pay into, so a crafted
//! transaction cannot route the output anywhere else.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::{hash::hashv, instruction::{AccountMeta, Instruction}, program::invoke_signed};
use anchor_spl::associated_token::get_associated_token_address_with_program_id;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

declare_id!("6PbdtGhixAeKYQk63RpD7jYDP7zavmyaMFeyGEiJrk3r");

#[cfg(feature = "mock")]
pub const LAUNCHLAB: Pubkey = pubkey!("HZvn3J1r8F3gABC6yJT7xQEkDPBR31y6TQxVugqYpjEJ");
#[cfg(all(feature = "devnet", not(feature = "mock")))]
pub const LAUNCHLAB: Pubkey = pubkey!("DRay6fNdQ5J82H7xV6uq2aV3mNrUZ1J4PgSKsWgptcm6");
#[cfg(not(any(feature = "devnet", feature = "mock")))]
pub const LAUNCHLAB: Pubkey = pubkey!("LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj");

#[cfg(feature = "devnet")]
pub const USDC: Pubkey = pubkey!("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
#[cfg(not(feature = "devnet"))]
pub const USDC: Pubkey = pubkey!("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");

pub const VAULT_SEED: &[u8] = b"vault";
/// The vault's trader: a data-less PDA that owns the vault's token accounts and signs
/// LaunchLab trades. Being system-owned lets it pay rent if LaunchLab creates a fee
/// account mid-trade. Only this program can sign for it.
pub const TRADER_SEED: &[u8] = b"trader";
pub const PHRASE_DOMAIN: &[u8] = b"canary-vault-v1|";
/// Wait before a home change made without the rescue phrase takes effect.
pub const HOME_CHANGE_DELAY: i64 = 72 * 60 * 60;

// Positions in LaunchLab's Swap account list (payer, authority, global_config,
// platform_config, pool_state, user_base_token, user_quote_token, base_vault,
// quote_vault, base_token_mint, quote_token_mint, base_token_program,
// quote_token_program, event_authority, program, ...extras).
const LL_PAYER: usize = 0;
const LL_USER_BASE: usize = 5;
const LL_USER_QUOTE: usize = 6;
const LL_BASE_MINT: usize = 9;
const LL_QUOTE_MINT: usize = 10;
const LL_PROGRAM: usize = 14;
const LL_MIN_ACCOUNTS: usize = 15;

#[program]
pub mod canary_vault {
    use super::*;

    /// Open a vault. `home` is where sells and withdrawals go. `phrase_hash` is
    /// sha256("canary-vault-v1|" || vault || "|" || phrase), computed in the browser.
    pub fn open_vault(ctx: Context<OpenVault>, home: Pubkey, phrase_hash: [u8; 32]) -> Result<()> {
        require!(home != Pubkey::default(), VaultError::BadHome);
        require!(phrase_hash != [0u8; 32], VaultError::BadPhraseHash);
        let v = &mut ctx.accounts.vault;
        v.owner = ctx.accounts.owner.key();
        v.home = home;
        v.phrase_hash = phrase_hash;
        v.pending_home = Pubkey::default();
        v.pending_since = 0;
        v.opened_at = Clock::get()?.unix_timestamp;
        v.bump = ctx.bumps.vault;
        emit!(VaultOpened { vault: v.key(), owner: v.owner, home });
        Ok(())
    }

    /// Pay `amount_in` USDC from the owner's wallet and buy on the LaunchLab curve.
    /// The tokens land in the vault's own token account.
    pub fn buy<'info>(
        ctx: Context<'_, '_, 'info, 'info, Trade<'info>>,
        amount_in: u64,
        minimum_amount_out: u64,
    ) -> Result<()> {
        require!(amount_in > 0, VaultError::ZeroAmount);
        let owner_quote = ctx.accounts.owner_quote.as_ref().ok_or(VaultError::MissingAccount)?;
        require_keys_eq!(owner_quote.owner, ctx.accounts.owner.key(), VaultError::WrongAccount);
        check_trade_accounts(&ctx)?;

        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.quote_token_program.to_account_info(),
                TransferChecked {
                    from: owner_quote.to_account_info(),
                    mint: ctx.accounts.quote_mint.to_account_info(),
                    to: ctx.accounts.vault_quote.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            amount_in,
            ctx.accounts.quote_mint.decimals,
        )?;

        let base_before = ctx.accounts.vault_base.amount;
        launchlab_swap(&ctx, "buy_exact_in", amount_in, minimum_amount_out)?;
        ctx.accounts.vault_base.reload()?;
        let got = ctx.accounts.vault_base.amount.saturating_sub(base_before);
        require!(got >= minimum_amount_out, VaultError::Slippage);
        emit!(VaultTrade { vault: ctx.accounts.vault.key(), mint: ctx.accounts.base_mint.key(), buy: true, amount_in, amount_out: got });
        Ok(())
    }

    /// Sell `amount_in` tokens from the vault on the LaunchLab curve.
    /// Every USDC the sale returns is sent to the home address in the same instruction.
    pub fn sell<'info>(
        ctx: Context<'_, '_, 'info, 'info, Trade<'info>>,
        amount_in: u64,
        minimum_amount_out: u64,
    ) -> Result<()> {
        require!(amount_in > 0, VaultError::ZeroAmount);
        let home_quote = ctx.accounts.home_quote.as_ref().ok_or(VaultError::MissingAccount)?;
        let expected = get_associated_token_address_with_program_id(
            &ctx.accounts.vault.home, &ctx.accounts.quote_mint.key(), &ctx.accounts.quote_token_program.key(),
        );
        require_keys_eq!(home_quote.key(), expected, VaultError::NotHome);
        check_trade_accounts(&ctx)?;

        let quote_before = ctx.accounts.vault_quote.amount;
        launchlab_swap(&ctx, "sell_exact_in", amount_in, minimum_amount_out)?;
        ctx.accounts.vault_quote.reload()?;
        let proceeds = ctx.accounts.vault_quote.amount.saturating_sub(quote_before);
        require!(proceeds >= minimum_amount_out, VaultError::Slippage);

        // Sweep the whole USDC balance home: the vault never keeps dollars.
        let sweep = ctx.accounts.vault_quote.amount;
        let vault_key = ctx.accounts.vault.key();
        let seeds: &[&[u8]] = &[TRADER_SEED, vault_key.as_ref(), &[ctx.bumps.trader]];
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.quote_token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.vault_quote.to_account_info(),
                    mint: ctx.accounts.quote_mint.to_account_info(),
                    to: home_quote.to_account_info(),
                    authority: ctx.accounts.trader.to_account_info(),
                },
                &[seeds],
            ),
            sweep,
            ctx.accounts.quote_mint.decimals,
        )?;
        emit!(VaultTrade { vault: ctx.accounts.vault.key(), mint: ctx.accounts.base_mint.key(), buy: false, amount_in, amount_out: proceeds });
        Ok(())
    }

    /// Move tokens out of the vault. They can only go to the home address.
    pub fn withdraw_home(ctx: Context<WithdrawHome>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::ZeroAmount);
        let v = &ctx.accounts.vault;
        let mint = ctx.accounts.mint.key();
        let tp = ctx.accounts.token_program.key();
        let trader = ctx.accounts.trader.key();
        require_keys_eq!(ctx.accounts.vault_token.key(), get_associated_token_address_with_program_id(&trader, &mint, &tp), VaultError::WrongAccount);
        require_keys_eq!(ctx.accounts.home_token.key(), get_associated_token_address_with_program_id(&v.home, &mint, &tp), VaultError::NotHome);
        let vault_key = v.key();
        let seeds: &[&[u8]] = &[TRADER_SEED, vault_key.as_ref(), &[ctx.bumps.trader]];
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.vault_token.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.home_token.to_account_info(),
                    authority: ctx.accounts.trader.to_account_info(),
                },
                &[seeds],
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        emit!(VaultWithdraw { vault: v.key(), mint, amount, home: v.home });
        Ok(())
    }

    /// Change home now by revealing the rescue phrase. A new phrase hash must be set
    /// at the same time, because the old phrase is now public.
    pub fn change_home_with_phrase(ctx: Context<OwnerOnly>, phrase: String, new_home: Pubkey, new_phrase_hash: [u8; 32]) -> Result<()> {
        require!(new_home != Pubkey::default(), VaultError::BadHome);
        require!(new_phrase_hash != [0u8; 32], VaultError::BadPhraseHash);
        let key = ctx.accounts.vault.key();
        let v = &mut ctx.accounts.vault;
        require!(phrase_matches(&key, &phrase, &v.phrase_hash), VaultError::WrongPhrase);
        require!(new_phrase_hash != v.phrase_hash, VaultError::BadPhraseHash);
        v.home = new_home;
        v.phrase_hash = new_phrase_hash;
        v.pending_home = Pubkey::default();
        v.pending_since = 0;
        emit!(HomeChanged { vault: key, home: new_home });
        Ok(())
    }

    /// Lost the phrase? Ask to change home. It takes effect after 72 hours,
    /// and the real phrase holder can cancel it in the meantime.
    pub fn request_home_change(ctx: Context<OwnerOnly>, new_home: Pubkey) -> Result<()> {
        require!(new_home != Pubkey::default(), VaultError::BadHome);
        let v = &mut ctx.accounts.vault;
        v.pending_home = new_home;
        v.pending_since = Clock::get()?.unix_timestamp;
        emit!(HomeChangeRequested { vault: v.key(), home: new_home, ready_at: v.pending_since + HOME_CHANGE_DELAY });
        Ok(())
    }

    pub fn finish_home_change(ctx: Context<OwnerOnly>) -> Result<()> {
        let v = &mut ctx.accounts.vault;
        require!(v.pending_home != Pubkey::default(), VaultError::NothingPending);
        require!(Clock::get()?.unix_timestamp >= v.pending_since + HOME_CHANGE_DELAY, VaultError::TooEarly);
        v.home = v.pending_home;
        v.pending_home = Pubkey::default();
        v.pending_since = 0;
        emit!(HomeChanged { vault: v.key(), home: v.home });
        Ok(())
    }

    /// Cancel a pending home change. Needs the rescue phrase, so someone holding
    /// a stolen wallet key cannot keep a hijack going.
    pub fn cancel_home_change(ctx: Context<OwnerOnly>, phrase: String, new_phrase_hash: [u8; 32]) -> Result<()> {
        let key = ctx.accounts.vault.key();
        let v = &mut ctx.accounts.vault;
        require!(phrase_matches(&key, &phrase, &v.phrase_hash), VaultError::WrongPhrase);
        require!(new_phrase_hash != [0u8; 32] && new_phrase_hash != v.phrase_hash, VaultError::BadPhraseHash);
        v.pending_home = Pubkey::default();
        v.pending_since = 0;
        v.phrase_hash = new_phrase_hash;
        Ok(())
    }
}

pub fn phrase_hash(vault: &Pubkey, phrase: &str) -> [u8; 32] {
    hashv(&[PHRASE_DOMAIN, vault.as_ref(), b"|", phrase.as_bytes()]).to_bytes()
}
fn phrase_matches(vault: &Pubkey, phrase: &str, expected: &[u8; 32]) -> bool {
    phrase.len() <= 512 && &phrase_hash(vault, phrase) == expected
}

fn check_trade_accounts<'info>(ctx: &Context<'_, '_, 'info, 'info, Trade<'info>>) -> Result<()> {
    let ra = ctx.remaining_accounts;
    require!(ra.len() >= LL_MIN_ACCOUNTS, VaultError::MissingAccount);
    let vault = ctx.accounts.trader.key();
    let quote_tp = ctx.accounts.quote_token_program.key();
    let base_tp = ctx.accounts.base_token_program.key();
    require_keys_eq!(ctx.accounts.vault_quote.key(), get_associated_token_address_with_program_id(&vault, &ctx.accounts.quote_mint.key(), &quote_tp), VaultError::WrongAccount);
    require_keys_eq!(ctx.accounts.vault_base.key(), get_associated_token_address_with_program_id(&vault, &ctx.accounts.base_mint.key(), &base_tp), VaultError::WrongAccount);
    require_keys_eq!(ra[LL_PAYER].key(), vault, VaultError::WrongAccount);
    require_keys_eq!(ra[LL_USER_BASE].key(), ctx.accounts.vault_base.key(), VaultError::WrongAccount);
    require_keys_eq!(ra[LL_USER_QUOTE].key(), ctx.accounts.vault_quote.key(), VaultError::WrongAccount);
    require_keys_eq!(ra[LL_BASE_MINT].key(), ctx.accounts.base_mint.key(), VaultError::WrongAccount);
    require_keys_eq!(ra[LL_QUOTE_MINT].key(), ctx.accounts.quote_mint.key(), VaultError::WrongAccount);
    require_keys_eq!(ra[LL_PROGRAM].key(), LAUNCHLAB, VaultError::WrongAccount);
    Ok(())
}

/// Call LaunchLab's swap with the vault signing as the trader. share_fee_rate is
/// always 0, so no extra fee receiver can be slipped into the call.
fn launchlab_swap<'info>(ctx: &Context<'_, '_, 'info, 'info, Trade<'info>>, name: &str, amount: u64, limit: u64) -> Result<()> {
    let trader = ctx.accounts.trader.key();
    let mut data = Vec::with_capacity(32);
    data.extend_from_slice(&hashv(&[b"global:", name.as_bytes()]).to_bytes()[..8]);
    data.extend_from_slice(&amount.to_le_bytes());
    data.extend_from_slice(&limit.to_le_bytes());
    data.extend_from_slice(&0u64.to_le_bytes());
    let metas = ctx.remaining_accounts.iter().map(|a| AccountMeta {
        pubkey: a.key(),
        is_signer: a.key() == trader,
        is_writable: a.is_writable,
    }).collect();
    let ix = Instruction { program_id: LAUNCHLAB, accounts: metas, data };
    let mut infos = ctx.remaining_accounts.to_vec();
    infos.push(ctx.accounts.launchlab_program.to_account_info());
    let vault_key = ctx.accounts.vault.key();
    invoke_signed(&ix, &infos, &[&[TRADER_SEED, vault_key.as_ref(), &[ctx.bumps.trader]]])?;
    Ok(())
}

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub owner: Pubkey,
    pub home: Pubkey,
    pub phrase_hash: [u8; 32],
    pub pending_home: Pubkey,
    pub pending_since: i64,
    pub opened_at: i64,
    pub bump: u8,
}

#[derive(Accounts)]
pub struct OpenVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init, payer = owner, space = 8 + Vault::INIT_SPACE, seeds = [VAULT_SEED, owner.key().as_ref()], bump)]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Trade<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [VAULT_SEED, owner.key().as_ref()], bump = vault.bump, has_one = owner)]
    pub vault: Account<'info, Vault>,
    /// Keyless trader PDA: owns the vault's token accounts and pays any rent LaunchLab needs.
    #[account(mut, seeds = [TRADER_SEED, vault.key().as_ref()], bump)]
    pub trader: SystemAccount<'info>,
    #[cfg_attr(not(feature = "mock"), account(address = USDC))]
    pub quote_mint: InterfaceAccount<'info, Mint>,
    pub base_mint: InterfaceAccount<'info, Mint>,
    #[account(mut, token::mint = quote_mint, token::authority = trader, token::token_program = quote_token_program)]
    pub vault_quote: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = base_mint, token::authority = trader, token::token_program = base_token_program)]
    pub vault_base: InterfaceAccount<'info, TokenAccount>,
    /// Buys: the owner's USDC account that pays.
    #[account(mut, token::mint = quote_mint, token::token_program = quote_token_program)]
    pub owner_quote: Option<InterfaceAccount<'info, TokenAccount>>,
    /// Sells: the home address's USDC account that gets paid.
    #[account(mut, token::mint = quote_mint, token::token_program = quote_token_program)]
    pub home_quote: Option<InterfaceAccount<'info, TokenAccount>>,
    pub quote_token_program: Interface<'info, TokenInterface>,
    pub base_token_program: Interface<'info, TokenInterface>,
    /// CHECK: pinned to Raydium LaunchLab.
    #[account(address = LAUNCHLAB)]
    pub launchlab_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct WithdrawHome<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [VAULT_SEED, owner.key().as_ref()], bump = vault.bump, has_one = owner)]
    pub vault: Account<'info, Vault>,
    /// CHECK: keyless trader PDA, verified by seeds.
    #[account(seeds = [TRADER_SEED, vault.key().as_ref()], bump)]
    pub trader: UncheckedAccount<'info>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = trader, token::token_program = token_program)]
    pub vault_token: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::token_program = token_program)]
    pub home_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct OwnerOnly<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED, owner.key().as_ref()], bump = vault.bump, has_one = owner)]
    pub vault: Account<'info, Vault>,
}

#[event]
pub struct VaultOpened { pub vault: Pubkey, pub owner: Pubkey, pub home: Pubkey }
#[event]
pub struct VaultTrade { pub vault: Pubkey, pub mint: Pubkey, pub buy: bool, pub amount_in: u64, pub amount_out: u64 }
#[event]
pub struct VaultWithdraw { pub vault: Pubkey, pub mint: Pubkey, pub amount: u64, pub home: Pubkey }
#[event]
pub struct HomeChanged { pub vault: Pubkey, pub home: Pubkey }
#[event]
pub struct HomeChangeRequested { pub vault: Pubkey, pub home: Pubkey, pub ready_at: i64 }

#[error_code]
pub enum VaultError {
    #[msg("Home address can't be empty")]
    BadHome,
    #[msg("Bad rescue phrase hash")]
    BadPhraseHash,
    #[msg("Amount must be above zero")]
    ZeroAmount,
    #[msg("A required account is missing")]
    MissingAccount,
    #[msg("Account doesn't belong to this vault")]
    WrongAccount,
    #[msg("Money can only go to the vault's home address")]
    NotHome,
    #[msg("Price moved more than your slippage")]
    Slippage,
    #[msg("Rescue phrase doesn't match")]
    WrongPhrase,
    #[msg("No home change is pending")]
    NothingPending,
    #[msg("The 72 hour wait isn't over yet")]
    TooEarly,
}
