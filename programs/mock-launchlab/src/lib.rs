//! Test-only stand-in for Raydium LaunchLab's swap. Same account order as the
//! real Swap context; fixed price of 1000 base units per quote unit.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

declare_id!("HZvn3J1r8F3gABC6yJT7xQEkDPBR31y6TQxVugqYpjEJ");
const PRICE: u64 = 1000;

#[program]
pub mod mock_launchlab {
    use super::*;
    pub fn buy_exact_in<'info>(ctx: Context<'_, '_, 'info, 'info, Swap<'info>>, amount_in: u64, minimum_amount_out: u64, share_fee_rate: u64) -> Result<()> {
        require!(share_fee_rate == 0, ErrorCode::ConstraintRaw);
        // Like the real program's init_if_needed fee vaults: the trader pays rent for a new account.
        if let [system, _platform_vault, creator_vault, ..] = ctx.remaining_accounts {
            if creator_vault.lamports() == 0 {
                let (pda, bump) = Pubkey::find_program_address(&[b"cfee"], &crate::ID);
                require_keys_eq!(pda, creator_vault.key());
                let rent = Rent::get()?.minimum_balance(8);
                anchor_lang::system_program::create_account(
                    CpiContext::new_with_signer(system.clone(), anchor_lang::system_program::CreateAccount {
                        from: ctx.accounts.payer.to_account_info(), to: creator_vault.clone() }, &[&[b"cfee", &[bump]]]),
                    rent, 8, &crate::ID)?;
            }
        }
        let out = amount_in * PRICE;
        require!(out >= minimum_amount_out, ErrorCode::ConstraintRaw);
        let a = &ctx.accounts;
        token::transfer(CpiContext::new(a.quote_token_program.to_account_info(), Transfer {
            from: a.user_quote_token.to_account_info(), to: a.quote_vault.to_account_info(), authority: a.payer.to_account_info() }), amount_in)?;
        let bump = ctx.bumps.authority;
        token::transfer(CpiContext::new_with_signer(a.base_token_program.to_account_info(), Transfer {
            from: a.base_vault.to_account_info(), to: a.user_base_token.to_account_info(), authority: a.authority.to_account_info() },
            &[&[b"vault_auth_seed", &[bump]]]), out)?;
        Ok(())
    }
    pub fn sell_exact_in(ctx: Context<Swap>, amount_in: u64, minimum_amount_out: u64, share_fee_rate: u64) -> Result<()> {
        require!(share_fee_rate == 0, ErrorCode::ConstraintRaw);
        let out = amount_in / PRICE;
        require!(out >= minimum_amount_out, ErrorCode::ConstraintRaw);
        let a = &ctx.accounts;
        token::transfer(CpiContext::new(a.base_token_program.to_account_info(), Transfer {
            from: a.user_base_token.to_account_info(), to: a.base_vault.to_account_info(), authority: a.payer.to_account_info() }), amount_in)?;
        let bump = ctx.bumps.authority;
        token::transfer(CpiContext::new_with_signer(a.quote_token_program.to_account_info(), Transfer {
            from: a.quote_vault.to_account_info(), to: a.user_quote_token.to_account_info(), authority: a.authority.to_account_info() },
            &[&[b"vault_auth_seed", &[bump]]]), out)?;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Swap<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: pda
    #[account(seeds = [b"vault_auth_seed"], bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: unused in mock
    pub global_config: UncheckedAccount<'info>,
    /// CHECK: unused in mock
    pub platform_config: UncheckedAccount<'info>,
    /// CHECK: unused in mock
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,
    #[account(mut)]
    pub user_base_token: Account<'info, TokenAccount>,
    #[account(mut)]
    pub user_quote_token: Account<'info, TokenAccount>,
    #[account(mut)]
    pub base_vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub quote_vault: Account<'info, TokenAccount>,
    /// CHECK: unused in mock
    pub base_token_mint: UncheckedAccount<'info>,
    /// CHECK: unused in mock
    pub quote_token_mint: UncheckedAccount<'info>,
    pub base_token_program: Program<'info, Token>,
    pub quote_token_program: Program<'info, Token>,
    /// CHECK: unused in mock
    pub event_authority: UncheckedAccount<'info>,
    /// CHECK: unused in mock
    pub program: UncheckedAccount<'info>,
}
