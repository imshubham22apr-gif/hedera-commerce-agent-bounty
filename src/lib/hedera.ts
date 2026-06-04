import {
  Client,
  PrivateKey,
  Transaction,
  TransferTransaction,
  AccountId,
  Hbar,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
  AccountBalanceQuery
} from "@hiero-ledger/sdk";
import * as dotenv from "dotenv";

dotenv.config();

let clientInstance: Client | null = null;
let activeTopicId: string | null = process.env.HCS_TOPIC_ID || null;

/**
 * Initializes and returns the Hedera Client for Testnet.
 */
export function getHederaClient(): Client {
  if (clientInstance) return clientInstance;

  const operatorId = process.env.OPERATOR_ID;
  const operatorKey = process.env.OPERATOR_KEY;

  if (!operatorId || !operatorKey) {
    throw new Error(
      "Missing OPERATOR_ID or OPERATOR_KEY in environment variables. Please check your .env.local file."
    );
  }

  clientInstance = Client.forTestnet().setOperator(
    operatorId,
    PrivateKey.fromStringECDSA(operatorKey)
  );

  return clientInstance;
}

/**
 * Automatically creates an HCS topic if none is configured.
 */
export async function getOrCreateTopicId(): Promise<string> {
  if (activeTopicId) return activeTopicId;

  const client = getHederaClient();
  console.log("HCS_TOPIC_ID not found in environment. Creating a new topic...");

  const transaction = await new TopicCreateTransaction().execute(client);
  const receipt = await transaction.getReceipt(client);
  
  if (!receipt.topicId) {
    throw new Error("Failed to create HCS Topic.");
  }

  activeTopicId = receipt.topicId.toString();
  console.log(`Successfully created new HCS Topic: ${activeTopicId}`);
  return activeTopicId;
}

/**
 * Logs a message (JSON receipt) to our Hedera Consensus Service topic.
 */
export async function logToHCS(message: Record<string, any>): Promise<string> {
  try {
    const client = getHederaClient();
    const topicId = await getOrCreateTopicId();
    const payload = JSON.stringify({
      timestamp: new Date().toISOString(),
      ...message
    });

    const transaction = await new TopicMessageSubmitTransaction()
      .setTopicId(topicId)
      .setMessage(payload)
      .execute(client);

    const receipt = await transaction.getReceipt(client);
    return receipt.status.toString();
  } catch (error) {
    console.error("Error logging to HCS topic:", error);
    return "FAILED_TO_LOG_HCS";
  }
}

/**
 * Verifies a client-signed TransferTransaction.
 * - Ensures it transfers the correct amount of HBAR to our operator address.
 * - Submits/executes the transaction on the Hedera Network to settle payment.
 */
export async function verifyAndExecutePayment(
  transactionBytesBase64: string,
  expectedAmountTinybars: number
): Promise<{ transactionId: string; status: string }> {
  const client = getHederaClient();
  const operatorId = process.env.OPERATOR_ID!;

  // 1. Decode transaction from base64
  const bytes = Buffer.from(transactionBytesBase64, "base64");
  const transaction = Transaction.fromBytes(bytes);

  // 2. Validate transaction type
  if (!(transaction instanceof TransferTransaction)) {
    throw new Error("Invalid transaction type: Expected a TransferTransaction.");
  }

  // 3. Inspect transfers
  const transfers = transaction.hbarTransfers;
  let receivedAmountTinybars = 0;

  // transfers is a map of AccountId to Hbar
  for (const [accountId, hbar] of transfers) {
    const accountStr = accountId.toString();
    const tinybars = hbar.toTinybars().toNumber();

    if (accountStr === operatorId && tinybars > 0) {
      receivedAmountTinybars += tinybars;
    }
  }

  console.log(`Verifying payment: Expected ${expectedAmountTinybars} tinybars. Receiver ${operatorId} receives ${receivedAmountTinybars} tinybars.`);

  if (receivedAmountTinybars < expectedAmountTinybars) {
    throw new Error(
      `Insufficient payment: Expected at least ${expectedAmountTinybars} tinybars, but transaction only transfers ${receivedAmountTinybars} tinybars to merchant account.`
    );
  }

  // 4. Submit the transaction to the network to execute the payment
  console.log("Payment details verified. Broadcasting transaction to Hedera testnet...");
  const response = await transaction.execute(client);
  const receipt = await response.getReceipt(client);

  return {
    transactionId: response.transactionId.toString(),
    status: receipt.status.toString()
  };
}

/**
 * Testnet Faucet to fund newly generated session wallets with a small HBAR amount.
 * Supports standard Account IDs and hex EVM addresses (triggering auto-creation).
 * Returns the transaction status and the resolved Hedera Account ID.
 */
export async function fundSessionWallet(
  recipientAddressOrEvm: string,
  amountHbar: number = 2
): Promise<{ status: string; accountId: string }> {
  const client = getHederaClient();
  const operatorId = process.env.OPERATOR_ID!;

  console.log(`Faucet: Funding target ${recipientAddressOrEvm} with ${amountHbar} HBAR...`);

  // 1. Construct the target AccountId
  const target = recipientAddressOrEvm.startsWith("0x")
    ? AccountId.fromEvmAddress(0, 0, recipientAddressOrEvm)
    : recipientAddressOrEvm;

  // 2. Perform the transfer
  const transaction = await new TransferTransaction()
    .addHbarTransfer(operatorId, new Hbar(-amountHbar))
    .addHbarTransfer(target, new Hbar(amountHbar))
    .execute(client);

  const receipt = await transaction.getReceipt(client);
  const status = receipt.status.toString();

  let resolvedAccountId = recipientAddressOrEvm;

  // 3. If EVM address, query mirror node to find resolved Account ID (0.0.x)
  if (recipientAddressOrEvm.startsWith("0x")) {
    console.log(`Faucet: Auto-created hollow account for ${recipientAddressOrEvm}. Resolving Account ID...`);
    
    // Poll mirror node up to 5 times with a 1-second delay
    for (let i = 0; i < 5; i++) {
      try {
        const res = await fetch(
          `https://testnet.mirrornode.hedera.com/api/v1/accounts/${recipientAddressOrEvm}`
        );
        if (res.ok) {
          const data = await res.json();
          if (data.account) {
            resolvedAccountId = data.account;
            console.log(`Faucet: Resolved account ID for ${recipientAddressOrEvm} -> ${resolvedAccountId}`);
            break;
          }
        }
      } catch (err) {
        // ignore and retry
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  return {
    status,
    accountId: resolvedAccountId,
  };
}

/**
 * Helper to fetch HBAR balance for any account.
 */
export async function getAccountBalance(accountIdStr: string): Promise<number> {
  const client = getHederaClient();
  const balance = await new AccountBalanceQuery()
    .setAccountId(accountIdStr)
    .execute(client);

  return balance.hbars.toTinybars().toNumber() / 100_000_000;
}
