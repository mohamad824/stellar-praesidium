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
//   -> (on start) {"type":"ready","sender":"G…","destination":"G…",…}
//   <- {"cmd":"prepare","amount":"1","memo":"…","validForSeconds":300}
//   -> {"type":"prepared","unsignedXdr":"…","hash":"…","sequence":"…"}
//   <- {"cmd":"sign-and-submit","unsignedXdr":"…","discardResponse":true}
//   -> {"type":"submitted","hash":"…","responseDiscarded":true}
//   <- {"cmd":"quit"}
//
// discardResponse models the real timeout-after-submission failure:
// the transaction is genuinely submitted to Horizon testnet, but the
// operator application never learns the outcome from the response —
// exactly the UNKNOWN state Praesidium must hold without blind retry.
import * as S from '@stellar/stellar-sdk';
import { createInterface } from 'node:readline';

const HORIZON = 'https://horizon-testnet.stellar.org';
const server = new S.Horizon.Server(HORIZON);
const senderKp = S.Keypair.random();
const destinationKp = S.Keypair.random();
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
  const [senderFund, destinationFund] = await Promise.all([
    friendbot(senderKp.publicKey()),
    friendbot(destinationKp.publicKey()),
  ]);
  await Promise.all([waitAccount(senderKp.publicKey()),
    waitAccount(destinationKp.publicKey())]);
  send({ type: 'ready', network: 'testnet',
    sender: senderKp.publicKey(),
    destination: destinationKp.publicKey(),
    friendbotHashes: [senderFund, destinationFund],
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
      // Existing application + Stellar SDK: load the real account
      // (real sequence) and build an unsigned payment transaction.
      const account = await server.loadAccount(senderKp.publicKey());
      const tx = new S.TransactionBuilder(account, {
        fee: S.BASE_FEE, networkPassphrase: S.Networks.TESTNET,
      }).addOperation(S.Operation.payment({
        destination: destinationKp.publicKey(),
        asset: S.Asset.native(), amount: String(req.amount),
      })).addMemo(S.Memo.text(String(req.memo)))
        .setTimeout(Number(req.validForSeconds) || 300).build();
      send({ type: 'prepared', unsignedXdr: tx.toXDR(),
        hash: Buffer.from(tx.hash()).toString('hex'),
        sequence: tx.sequence, signatures: tx.signatures.length });
    } else if (req.cmd === 'sign-and-submit') {
      // Wallet/signer + submission stay here, outside Praesidium.
      const tx = S.TransactionBuilder.fromXDR(
        req.unsignedXdr, S.Networks.TESTNET);
      if (tx.source !== senderKp.publicKey())
        throw new Error('refusing to sign for a foreign source account');
      tx.sign(senderKp);
      const hash = Buffer.from(tx.hash()).toString('hex');
      const result = await server.submitTransaction(tx);
      if (req.discardResponse) {
        // Genuinely submitted; the outcome is deliberately not
        // reported back, modelling a response lost to a timeout.
        send({ type: 'submitted', hash, responseDiscarded: true,
          note: 'submitted to Horizon testnet; outcome withheld '
            + 'from the caller to model timeout-after-submission' });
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
