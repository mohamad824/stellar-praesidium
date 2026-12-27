#!/usr/bin/env node
// EXTERNAL operator workflow — NOT Praesidium code.
//
// This separate OS process stands in for the operator's existing
// application + wallet + signer + submission path. It is the only
// process that ever holds keys: disposable Stellar TESTNET keypairs
// are created in this process's memory, funded by friendbot (no real
// funds, no value), used to sign, and die at exit. Secrets are never
// printed, returned, or stored; only public keys, unsigned XDR,
// transaction hashes and Horizon results cross the process boundary
// (JSON lines on stdin/stdout).
//
// Protocol (one JSON object per line):
//   -> (on start) {"type":"ready","sender":"G…","controlSender":"G…",…}
//   <- {"cmd":"prepare","account":"sender","amount":"1","memo":"…"}
//   -> {"type":"prepared","unsignedXdr":"…","hash":"…","sequence":"…"}
//   <- {"cmd":"sign-and-submit","unsignedXdr":"…","discardResponse":true}
//   -> {"type":"submitted","hash":"…","responseDiscarded":true}
//   <- {"cmd":"quit"}
//
// Sequence allocation: each prepare reserves the NEXT sequence number
// for that source account (loaded once from Horizon, then counted up
// locally — the way a real channel-account / sequence-managed sender
// behaves). Three channels therefore prepare three genuinely
// executable transactions (sequences n+1, n+2, n+3), not three copies
// of one sequence distinguished only by hash/timebounds: without a
// guard, submitting them in order pays the same obligation repeatedly.
//
// discardResponse is a RESPONSE-LOSS-AFTER-SUBMISSION model, not a
// network-failure test: the transaction is genuinely submitted to
// Horizon testnet and succeeds there, but the outcome is deliberately
// withheld from the caller, who therefore faces UNKNOWN. No network
// fault is injected or claimed.
import * as S from '@stellar/stellar-sdk';
import { createInterface } from 'node:readline';

const HORIZON = 'https://horizon-testnet.stellar.org';
const server = new S.Horizon.Server(HORIZON);
const senderKp = S.Keypair.random();
// Control-arm sender: a second operator account used to prove, on
// real testnet and WITHOUT Praesidium, that alternative transactions
// with distinct valid sequences both execute as separate payments.
const controlKp = S.Keypair.random();
const destinationKp = S.Keypair.random();
// Per-account next transaction sequence, seeded from Horizon once.
const accounts = {
  sender: { kp: senderKp, nextSequence: null },
  control: { kp: controlKp, nextSequence: null },
};
const send = obj => process.stdout.write(JSON.stringify(obj) + '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function friendbot(pub) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(
      `https://friendbot.stellar.org?addr=${encodeURIComponent(pub)}`);
    const body = await r.json().catch(() => null);
    if (r.ok && body?.hash) return body.hash;
    await sleep(3000);
  }
  throw new Error('friendbot funding failed (testnet prerequisite)');
}
async function waitAccount(pub) {
  for (let i = 0; i < 30; i++) {
    try { return await server.loadAccount(pub); }
    catch { await sleep(1500); }
  }
  throw new Error(`account ${pub} not visible on Horizon testnet`);
}

try {
  const [senderFund, controlFund, destinationFund] = await Promise.all([
    friendbot(senderKp.publicKey()),
    friendbot(controlKp.publicKey()),
    friendbot(destinationKp.publicKey()),
  ]);
  await Promise.all([waitAccount(senderKp.publicKey()),
    waitAccount(controlKp.publicKey()),
    waitAccount(destinationKp.publicKey())]);
  send({ type: 'ready', network: 'testnet',
    sender: senderKp.publicKey(),
    controlSender: controlKp.publicKey(),
    destination: destinationKp.publicKey(),
    friendbotHashes: [senderFund, controlFund, destinationFund],
    keysHeldBy: 'external-operator-workflow process only',
    secretsExported: false });
} catch (e) {
  send({ type: 'error', stage: 'setup', detail: String(e.message || e) });
  process.exit(2);
}

const rl = createInterface({ input: process.stdin });
for await (const line of rl) {
  if (!line.trim()) continue;
  let req;
  try { req = JSON.parse(line); }
  catch { send({ type: 'error', detail: 'malformed JSON line' }); continue; }
  try {
    if (req.cmd === 'quit') break;
    if (req.cmd === 'prepare') {
      // Existing application + Stellar SDK: build an unsigned payment
      // transaction with the next valid sequence for this source
      // account. The on-ledger sequence is loaded once; every later
      // prepare counts up, so concurrent channels hold distinct,
      // individually executable transactions (n+1, n+2, n+3, …).
      const acct = accounts[req.account ?? 'sender'];
      if (!acct) throw new Error(`unknown account ${req.account}`);
      if (acct.nextSequence === null) {
        const loaded = await server.loadAccount(acct.kp.publicKey());
        acct.nextSequence = BigInt(loaded.sequence) + 1n;
      }
      const sequence = acct.nextSequence;
      acct.nextSequence += 1n;
      const source = new S.Account(acct.kp.publicKey(),
        (sequence - 1n).toString());
      const tx = new S.TransactionBuilder(source, {
        fee: S.BASE_FEE, networkPassphrase: S.Networks.TESTNET,
      }).addOperation(S.Operation.payment({
        destination: destinationKp.publicKey(),
        asset: S.Asset.native(), amount: String(req.amount),
      })).addMemo(S.Memo.text(String(req.memo)))
        .setTimeout(Number(req.validForSeconds) || 300).build();
      if (BigInt(tx.sequence) !== sequence)
        throw new Error('sequence allocation mismatch');
      send({ type: 'prepared', account: req.account ?? 'sender',
        unsignedXdr: tx.toXDR(),
        hash: Buffer.from(tx.hash()).toString('hex'),
        sequence: tx.sequence, signatures: tx.signatures.length });
    } else if (req.cmd === 'sign-and-submit') {
      // Wallet/signer + submission stay here, outside Praesidium.
      const tx = S.TransactionBuilder.fromXDR(
        req.unsignedXdr, S.Networks.TESTNET);
      const acct = Object.values(accounts)
        .find(a => a.kp.publicKey() === tx.source);
      if (!acct)
        throw new Error('refusing to sign for a foreign source account');
      tx.sign(acct.kp);
      const hash = Buffer.from(tx.hash()).toString('hex');
      const result = await server.submitTransaction(tx);
      if (req.discardResponse) {
        // Genuinely submitted and successful on Horizon; the outcome
        // is deliberately withheld from the caller. This models a
        // response lost AFTER submission — it is not a network
        // failure test and injects no network fault.
        send({ type: 'submitted', hash, responseDiscarded: true,
          note: 'submitted to Horizon testnet; outcome withheld '
            + 'from the caller (response-loss-after-submission '
            + 'model, not a network-failure test)' });
      } else {
        send({ type: 'submitted', hash, responseDiscarded: false,
          ledger: result.ledger, successful: result.successful });
      }
    } else {
      send({ type: 'error', detail: `unknown cmd ${req.cmd}` });
    }
  } catch (e) {
    send({ type: 'error', cmd: req.cmd ?? null,
      detail: String(e?.response?.data?.extras?.result_codes
        ? JSON.stringify(e.response.data.extras.result_codes)
        : e.message || e) });
  }
}
process.exit(0);
