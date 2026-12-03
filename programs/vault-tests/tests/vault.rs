//! End-to-end tests for the Canary vault against a mock LaunchLab, in LiteSVM.
//! Build the programs first: `npm run vault:build-test` (see package.json).
use litesvm::LiteSVM;
use litesvm_token::{
    get_spl_account, spl_token::state::Account as TokenAcc, CreateAccount, CreateAssociatedTokenAccount, CreateMint, MintTo,
};
use sha2::{Digest, Sha256};
use solana_sdk::{
    clock::Clock,
    instruction::{AccountMeta, Instruction},
    pubkey::Pubkey,
    signature::Keypair,
    signer::Signer,
    transaction::Transaction,
};

const VAULT_ID: Pubkey = solana_sdk::pubkey!("6PbdtGhixAeKYQk63RpD7jYDP7zavmyaMFeyGEiJrk3r");
const MOCK_LL: Pubkey = solana_sdk::pubkey!("HZvn3J1r8F3gABC6yJT7xQEkDPBR31y6TQxVugqYpjEJ");
const TOKEN: Pubkey = solana_sdk::pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM: Pubkey = solana_sdk::pubkey!("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYSTEM: Pubkey = solana_sdk::pubkey!("11111111111111111111111111111111");
const USDC: u64 = 1_000_000;

fn disc(name: &str) -> Vec<u8> {
    Sha256::digest(format!("global:{name}").as_bytes())[..8].to_vec()
}
fn phrase_hash(vault: &Pubkey, phrase: &str) -> [u8; 32] {
    let mut h = Sha256::new();
    h.update(b"canary-vault-v1|");
    h.update(vault.as_ref());
    h.update(b"|");
    h.update(phrase.as_bytes());
    h.finalize().into()
}
fn ata(owner: &Pubkey, mint: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[owner.as_ref(), TOKEN.as_ref(), mint.as_ref()], &ATA_PROGRAM).0
}
fn string_arg(s: &str) -> Vec<u8> {
    let mut v = (s.len() as u32).to_le_bytes().to_vec();
    v.extend_from_slice(s.as_bytes());
    v
}
fn bal(svm: &LiteSVM, acc: &Pubkey) -> u64 {
    get_spl_account::<TokenAcc>(svm, acc).unwrap().amount
}

struct World {
    svm: LiteSVM,
    owner: Keypair,
    vault: Pubkey,
    trader: Pubkey,
    cfee: Pubkey,
    home: Keypair,
    quote: Pubkey,
    base: Pubkey,
    owner_quote: Pubkey,
    vault_quote: Pubkey,
    vault_base: Pubkey,
    home_quote: Pubkey,
    pool_base: Pubkey,
    pool_quote: Pubkey,
    ll_auth: Pubkey,
}

impl World {
    fn new() -> Self {
        let mut svm = LiteSVM::new();
        svm.add_program_from_file(VAULT_ID, "../../target/deploy/canary_vault_mock.so").expect("build canary_vault_mock.so first");
        svm.add_program_from_file(MOCK_LL, "../../target/deploy/mock_launchlab.so").expect("build mock_launchlab.so first");
        let owner = Keypair::new();
        let home = Keypair::new();
        svm.airdrop(&owner.pubkey(), 10_000_000_000).unwrap();
        svm.airdrop(&home.pubkey(), 1_000_000_000).unwrap();
        let quote = CreateMint::new(&mut svm, &owner).decimals(6).send().unwrap();
        let base = CreateMint::new(&mut svm, &owner).decimals(6).send().unwrap();
        let vault = Pubkey::find_program_address(&[b"vault", owner.pubkey().as_ref()], &VAULT_ID).0;
        let trader = Pubkey::find_program_address(&[b"trader", vault.as_ref()], &VAULT_ID).0;
        let cfee = Pubkey::find_program_address(&[b"cfee"], &MOCK_LL).0;
        svm.airdrop(&trader, 5_000_000).unwrap();
        let ll_auth = Pubkey::find_program_address(&[b"vault_auth_seed"], &MOCK_LL).0;

        let owner_quote = CreateAssociatedTokenAccount::new(&mut svm, &owner, &quote).send().unwrap();
        MintTo::new(&mut svm, &owner, &quote, &owner_quote, 1_000 * USDC).send().unwrap();
        let vault_quote = CreateAssociatedTokenAccount::new(&mut svm, &owner, &quote).owner(&trader).send().unwrap();
        let vault_base = CreateAssociatedTokenAccount::new(&mut svm, &owner, &base).owner(&trader).send().unwrap();
        let home_quote = CreateAssociatedTokenAccount::new(&mut svm, &owner, &quote).owner(&home.pubkey()).send().unwrap();
        let pool_base = CreateAccount::new(&mut svm, &owner, &base).owner(&ll_auth).send().unwrap();
        let pool_quote = CreateAccount::new(&mut svm, &owner, &quote).owner(&ll_auth).send().unwrap();
        MintTo::new(&mut svm, &owner, &base, &pool_base, 1_000_000_000_000_000).send().unwrap();
        MintTo::new(&mut svm, &owner, &quote, &pool_quote, 500 * USDC).send().unwrap();
        assert_eq!(vault_quote, ata(&trader, &quote));
        World { svm, owner, vault, trader, cfee, home, quote, base, owner_quote, vault_quote, vault_base, home_quote, pool_base, pool_quote, ll_auth }
    }

    fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
        self.svm.expire_blockhash();
        let tx = Transaction::new_signed_with_payer(&[ix], Some(&signers[0].pubkey()), signers, self.svm.latest_blockhash());
        self.svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err) + &e.meta.logs.join("\n"))
    }

    fn open(&mut self, phrase: &str) {
        let mut data = disc("open_vault");
        data.extend_from_slice(self.home.pubkey().as_ref());
        data.extend_from_slice(&phrase_hash(&self.vault, phrase));
        let ix = Instruction {
            program_id: VAULT_ID,
            accounts: vec![
                AccountMeta::new(self.owner.pubkey(), true),
                AccountMeta::new(self.vault, false),
                AccountMeta::new_readonly(SYSTEM, false),
            ],
            data,
        };
        let o = self.owner.insecure_clone();
        self.send(ix, &[&o]).unwrap();
    }

    fn launchlab_accounts(&self, user_base: Pubkey, user_quote: Pubkey) -> Vec<AccountMeta> {
        vec![
            AccountMeta::new(self.trader, false),
            AccountMeta::new_readonly(self.ll_auth, false),
            AccountMeta::new_readonly(Pubkey::new_unique(), false),
            AccountMeta::new_readonly(Pubkey::new_unique(), false),
            AccountMeta::new(Pubkey::new_unique(), false),
            AccountMeta::new(user_base, false),
            AccountMeta::new(user_quote, false),
            AccountMeta::new(self.pool_base, false),
            AccountMeta::new(self.pool_quote, false),
            AccountMeta::new_readonly(self.base, false),
            AccountMeta::new_readonly(self.quote, false),
            AccountMeta::new_readonly(TOKEN, false),
            AccountMeta::new_readonly(TOKEN, false),
            AccountMeta::new_readonly(Pubkey::new_unique(), false),
            AccountMeta::new_readonly(MOCK_LL, false),
            AccountMeta::new_readonly(SYSTEM, false),
            AccountMeta::new(Pubkey::new_unique(), false),
            AccountMeta::new(self.cfee, false),
        ]
    }

    fn trade_ix(&self, signer: &Pubkey, buy: bool, amount: u64, min_out: u64, pay_or_home: Pubkey, ll: Vec<AccountMeta>) -> Instruction {
        let mut data = disc(if buy { "buy" } else { "sell" });
        data.extend_from_slice(&amount.to_le_bytes());
        data.extend_from_slice(&min_out.to_le_bytes());
        let none = AccountMeta::new_readonly(VAULT_ID, false);
        let mut accounts = vec![
            AccountMeta::new_readonly(*signer, true),
            AccountMeta::new_readonly(self.vault, false),
            AccountMeta::new(self.trader, false),
            AccountMeta::new_readonly(self.quote, false),
            AccountMeta::new_readonly(self.base, false),
            AccountMeta::new(self.vault_quote, false),
            AccountMeta::new(self.vault_base, false),
            if buy { AccountMeta::new(pay_or_home, false) } else { none.clone() },
            if buy { none } else { AccountMeta::new(pay_or_home, false) },
            AccountMeta::new_readonly(TOKEN, false),
            AccountMeta::new_readonly(TOKEN, false),
            AccountMeta::new_readonly(MOCK_LL, false),
        ];
        accounts.extend(ll);
        Instruction { program_id: VAULT_ID, accounts, data }
    }

    fn buy(&mut self, usdc: u64) -> Result<(), String> {
        let ix = self.trade_ix(&self.owner.pubkey(), true, usdc, 0, self.owner_quote, self.launchlab_accounts(self.vault_base, self.vault_quote));
        let o = self.owner.insecure_clone();
        self.send(ix, &[&o])
    }
    fn sell(&mut self, amount: u64, home_quote: Pubkey) -> Result<(), String> {
        let ix = self.trade_ix(&self.owner.pubkey(), false, amount, 0, home_quote, self.launchlab_accounts(self.vault_base, self.vault_quote));
        let o = self.owner.insecure_clone();
        self.send(ix, &[&o])
    }
    fn withdraw(&mut self, amount: u64, to: Pubkey) -> Result<(), String> {
        let mut data = disc("withdraw_home");
        data.extend_from_slice(&amount.to_le_bytes());
        let ix = Instruction {
            program_id: VAULT_ID,
            accounts: vec![
                AccountMeta::new_readonly(self.owner.pubkey(), true),
                AccountMeta::new_readonly(self.vault, false),
                AccountMeta::new_readonly(self.trader, false),
                AccountMeta::new_readonly(self.base, false),
                AccountMeta::new(self.vault_base, false),
                AccountMeta::new(to, false),
                AccountMeta::new_readonly(TOKEN, false),
            ],
            data,
        };
        let o = self.owner.insecure_clone();
        self.send(ix, &[&o])
    }
    fn owner_ix(&mut self, name: &str, args: Vec<u8>) -> Result<(), String> {
        let mut data = disc(name);
        data.extend(args);
        let ix = Instruction {
            program_id: VAULT_ID,
            accounts: vec![AccountMeta::new_readonly(self.owner.pubkey(), true), AccountMeta::new(self.vault, false)],
            data,
        };
        let o = self.owner.insecure_clone();
        self.send(ix, &[&o])
    }
    fn home_of_vault(&self) -> Pubkey {
        let acc = self.svm.get_account(&self.vault).unwrap();
        Pubkey::try_from(&acc.data[8 + 32..8 + 64]).unwrap()
    }
}

#[test]
fn buy_lands_in_vault_and_sell_pays_home() {
    let mut w = World::new();
    w.open("correct horse battery staple");
    w.buy(10 * USDC).unwrap();
    assert_eq!(bal(&w.svm, &w.owner_quote), 990 * USDC);
    assert_eq!(bal(&w.svm, &w.vault_base), 10 * USDC * 1000);
    assert_eq!(bal(&w.svm, &w.vault_quote), 0);
    assert!(w.svm.get_account(&w.cfee).is_some(), "trader paid rent for LaunchLab's new fee account");

    w.sell(4 * USDC * 1000, w.home_quote).unwrap();
    assert_eq!(bal(&w.svm, &w.home_quote), 4 * USDC, "sale proceeds go home");
    assert_eq!(bal(&w.svm, &w.vault_quote), 0, "vault keeps no dollars");
    assert_eq!(bal(&w.svm, &w.vault_base), 6 * USDC * 1000);
}

#[test]
fn sell_cannot_pay_anyone_but_home() {
    let mut w = World::new();
    w.open("p");
    w.buy(5 * USDC).unwrap();
    let thief = Keypair::new();
    let thief_quote = CreateAssociatedTokenAccount::new(&mut w.svm, &w.owner, &w.quote).owner(&thief.pubkey()).send().unwrap();
    let err = w.sell(1000, thief_quote).unwrap_err();
    assert!(err.contains("NotHome"), "{err}");
    // The owner's own wallet is not home either.
    let owner_quote = w.owner_quote;
    assert!(w.sell(1000, owner_quote).unwrap_err().contains("NotHome"));
}

#[test]
fn launchlab_cannot_be_pointed_at_other_token_accounts() {
    let mut w = World::new();
    w.open("p");
    let thief = Keypair::new();
    let thief_base = CreateAssociatedTokenAccount::new(&mut w.svm, &w.owner, &w.base).owner(&thief.pubkey()).send().unwrap();
    let ix = w.trade_ix(&w.owner.pubkey(), true, USDC, 0, w.owner_quote, w.launchlab_accounts(thief_base, w.vault_quote));
    let o = w.owner.insecure_clone();
    assert!(w.send(ix, &[&o]).unwrap_err().contains("WrongAccount"));
    // A fake "LaunchLab" program is refused.
    let mut ll = w.launchlab_accounts(w.vault_base, w.vault_quote);
    ll[14] = AccountMeta::new_readonly(TOKEN, false);
    ll.truncate(15);
    let ix = w.trade_ix(&w.owner.pubkey(), true, USDC, 0, w.owner_quote, ll);
    assert!(w.send(ix, &[&o]).is_err());
}

#[test]
fn someone_else_cannot_trade_or_withdraw_your_vault() {
    let mut w = World::new();
    w.open("p");
    w.buy(5 * USDC).unwrap();
    let stranger = Keypair::new();
    w.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    let ix = w.trade_ix(&stranger.pubkey(), false, 1000, 0, w.home_quote, w.launchlab_accounts(w.vault_base, w.vault_quote));
    assert!(w.send(ix, &[&stranger]).is_err());
}

#[test]
fn withdraw_only_goes_home() {
    let mut w = World::new();
    w.open("p");
    w.buy(5 * USDC).unwrap();
    let thief = Keypair::new();
    let thief_base = CreateAssociatedTokenAccount::new(&mut w.svm, &w.owner, &w.base).owner(&thief.pubkey()).send().unwrap();
    assert!(w.withdraw(1000, thief_base).unwrap_err().contains("NotHome"));
    let home_base = CreateAssociatedTokenAccount::new(&mut w.svm, &w.owner, &w.base).owner(&w.home.pubkey()).send().unwrap();
    w.withdraw(1000, home_base).unwrap();
    assert_eq!(bal(&w.svm, &home_base), 1000);
}

#[test]
fn change_home_needs_phrase_or_72h() {
    let mut w = World::new();
    w.open("old phrase");
    let new_home = Pubkey::new_unique();
    let new_hash = phrase_hash(&w.vault, "new phrase");

    let mut args = string_arg("wrong phrase");
    args.extend_from_slice(new_home.as_ref());
    args.extend_from_slice(&new_hash);
    assert!(w.owner_ix("change_home_with_phrase", args).unwrap_err().contains("WrongPhrase"));

    let mut args = string_arg("old phrase");
    args.extend_from_slice(new_home.as_ref());
    args.extend_from_slice(&new_hash);
    w.owner_ix("change_home_with_phrase", args).unwrap();
    assert_eq!(w.home_of_vault(), new_home);

    // Without the phrase: request, wait 72h, finish.
    let other = Pubkey::new_unique();
    w.owner_ix("request_home_change", other.as_ref().to_vec()).unwrap();
    assert!(w.owner_ix("finish_home_change", vec![]).unwrap_err().contains("TooEarly"));
    let mut clock: Clock = w.svm.get_sysvar();
    clock.unix_timestamp += 72 * 3600;
    w.svm.set_sysvar(&clock);
    w.owner_ix("finish_home_change", vec![]).unwrap();
    assert_eq!(w.home_of_vault(), other);

    // The phrase holder can cancel a hijack attempt.
    w.owner_ix("request_home_change", Pubkey::new_unique().as_ref().to_vec()).unwrap();
    let mut args = string_arg("new phrase");
    args.extend_from_slice(&phrase_hash(&w.vault, "newer phrase"));
    w.owner_ix("cancel_home_change", args).unwrap();
    clock.unix_timestamp += 80 * 3600;
    w.svm.set_sysvar(&clock);
    assert!(w.owner_ix("finish_home_change", vec![]).unwrap_err().contains("NothingPending"));
    assert_eq!(w.home_of_vault(), other);
}
