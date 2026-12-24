import assert from "node:assert/strict";
import { test } from "node:test";
import { getWallets } from "@wallet-standard/app";
import {
  singleInstructionPlan,
  compileTransaction,
  getCompiledTransactionMessageDecoder,
  appendTransactionMessageInstruction,
  createTransactionMessage,
  generateKeyPairSigner,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from "@solana/kit";
import { createTransactionClient, CLUSTERS } from "../app/lib/solana-client.ts";
import { discoverWallets } from "../app/lib/wallet/standard.ts";
import { createWalletSigner } from "../app/lib/wallet/signer.ts";

const feature = "solana:signTransaction";
const chain = "solana:devnet";
const address = "11111111111111111111111111111111";

function memoMessage(version, payer) {
  return pipe(
    createTransactionMessage({ version }),
    (msg) => setTransactionMessageFeePayerSigner(payer, msg),
    (msg) =>
      setTransactionMessageLifetimeUsingBlockhash(
        { blockhash: address, lastValidBlockHeight: 100n },
        msg
      ),
    (msg) =>
      appendTransactionMessageInstruction(
        { programAddress: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr" },
        msg
      )
  );
}

for (const version of [0, 1]) {
  test(`V1 request: ${version === 1 ? "accepts" : "rejects"} a signed V${version} response`, async () => {
    const payer = await generateKeyPairSigner();
    const signed = await signTransactionMessageWithSigners(
      memoMessage(version, payer)
    );
    const signer = createWalletSigner(
      {
        account: { address: payer.address, chains: [chain] },
        signTransaction: async () => getTransactionEncoder().encode(signed),
      },
      chain
    );
    const result = signTransactionMessageWithSigners(memoMessage(1, signer));
    if (version === 0) {
      await assert.rejects(result, /expected a V1 transaction/i);
    } else {
      const tx = await result;
      assert.deepEqual(tx.messageBytes, signed.messageBytes);
      assert.deepEqual(
        tx.signatures[payer.address],
        signed.signatures[payer.address]
      );
    }
  });
}

async function connect(t, versions, features = [feature], chains = [chain]) {
  const accounts = [
    { address, chains, features, publicKey: new Uint8Array(32) },
  ];
  const wallet = {
    name: "Test wallet",
    accounts,
    chains,
    features: {
      "standard:connect": { connect: async () => ({ accounts }) },
      [feature]: {
        supportedTransactionVersions: versions,
        signTransaction: t.mock.fn(),
      },
      "solana:signAndSendTransaction": { supportedTransactionVersions: [1] },
    },
  };
  t.after(getWallets().register(wallet));
  const session = await discoverWallets()
    .find((c) => c.id === wallet.name)
    .connect();
  return { wallet, session };
}

for (const cluster of CLUSTERS) {
  test(`plans and encodes V1 on ${cluster} without sending`, async (t) => {
    const { session } = await connect(
      t,
      [0, 1],
      [feature],
      [`solana:${cluster}`]
    );
    const signer = createWalletSigner(session, `solana:${cluster}`);
    assert.ok(signer);
    const client = createTransactionClient(cluster, signer);
    const plan = await client.transactionPlanner(
      singleInstructionPlan({
        programAddress: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
      })
    );
    assert.equal(plan.kind, "single");
    assert.equal(plan.message.feePayer.address, address);
    const tx = compileTransaction(plan.message);
    assert.equal(
      getCompiledTransactionMessageDecoder().decode(tx.messageBytes).version,
      1
    );
  });
}

test("disables signing on unsupported networks and restores it on return", async (t) => {
  const { session, wallet } = await connect(t, [1]);
  assert.ok(createWalletSigner(session, chain));
  assert.equal(createWalletSigner(session, "solana:localnet"), undefined);
  assert.ok(createWalletSigner(session, chain));
  assert.equal(wallet.features[feature].signTransaction.mock.callCount(), 0);
});

test("a V0 signing wallet stays connected without a V1 signer", async (t) => {
  const { session } = await connect(t, ["legacy", 0]);
  assert.equal(session.account.address, address);
  assert.equal(createWalletSigner(session, chain), undefined);
});

test("the account must also allow signing", async (t) => {
  const { session } = await connect(t, [1], []);
  assert.equal(session.signTransaction, undefined);
});

test("rechecks the network, versions and active account before signing", async (t) => {
  const versions = [1];
  const { wallet, session } = await connect(t, versions);
  const bytes = new Uint8Array();
  await assert.rejects(
    session.signTransaction(bytes, "solana:mainnet"),
    /network/
  );
  versions.pop();
  await assert.rejects(session.signTransaction(bytes, chain), /capabilities/);
  versions.push(1);
  wallet.accounts = [{ ...wallet.accounts[0], features: [] }];
  await assert.rejects(session.signTransaction(bytes, chain), /capabilities/);
  wallet.accounts = [];
  await assert.rejects(session.signTransaction(bytes, chain), /account/);
  assert.equal(wallet.features[feature].signTransaction.mock.callCount(), 0);
});
