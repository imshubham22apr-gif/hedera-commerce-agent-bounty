import { PrivateKey } from "@hiero-ledger/sdk";

function main() {
  console.log("Generating fresh Hedera ECDSA Key Pair...");
  
  // Generate ECDSA private key (EVM compatible)
  const privateKey = PrivateKey.generateECDSA();
  const publicKey = privateKey.publicKey;
  const evmAddress = publicKey.toEvmAddress();

  console.log("\n------------------------------------------------");
  console.log("Generated Credentials:");
  console.log(`Private Key (Hex): ${privateKey.toString()}`);
  console.log(`Public Key (Hex):  ${publicKey.toString()}`);
  console.log(`EVM Address:        0x${evmAddress}`);
  console.log("------------------------------------------------\n");
  console.log("INSTRUCTIONS:");
  console.log("1. Copy the EVM Address or Public Key.");
  console.log("2. Use a Hedera Testnet Faucet or login to https://portal.hedera.com/ to fund it.");
  console.log("3. Once funded, obtain your Account ID (e.g. 0.0.12345678).");
  console.log("4. Add both ACCOUNT_ID and PRIVATE_KEY to your .env.local file.");
}

main();
