import { NextResponse } from "next/server";
import { verifyAndExecutePayment, logToHCS } from "@/lib/hedera";
import { executeAgentTask } from "@/lib/agent";
import * as crypto from "crypto";

// Service Prices in HBAR
const PRICES_HBAR: Record<string, number> = {
  code_refactor: 1, // 1 HBAR
  travel_planner: 2, // 2 HBAR
  smart_summarizer: 1, // 1 HBAR
};

// Convert HBAR to tinybars (1 HBAR = 10^8 tinybars)
const HBAR_TO_TINYBARS = 100_000_000;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { taskType, prompt } = body;

    if (!taskType || !prompt) {
      return NextResponse.json(
        { error: "Missing taskType or prompt parameters." },
        { status: 400 }
      );
    }

    const priceHbar = PRICES_HBAR[taskType] || 1;
    const priceTinybars = priceHbar * HBAR_TO_TINYBARS;
    const operatorId = process.env.OPERATOR_ID!;

    // Extract transaction signature header
    const paymentTxBase64 = request.headers.get("x-payment-transaction");

    // 1. If payment transaction header is missing, return HTTP 402 with x402 headers
    if (!paymentTxBase64) {
      console.log(`x402: Payment transaction missing for task ${taskType}. Returning 402...`);
      return new NextResponse(
        JSON.stringify({
          paymentRequired: true,
          message: `Payment of ${priceHbar} HBAR is required to access this service.`,
          priceHbar,
          priceTinybars,
          destination: operatorId,
        }),
        {
          status: 402,
          headers: {
            "Content-Type": "application/json",
            "x402-payment-required": "true",
            "x-payment-price": priceTinybars.toString(),
            "x-payment-asset": "0.0.0", // indicates native HBAR
            "x-payment-destination": operatorId,
            "x-payment-network": "hedera:testnet",
          },
        }
      );
    }

    // 2. Payment is attached, verify and execute on-chain
    console.log(`x402: Received payment transaction. Processing...`);
    let verificationResult;
    try {
      verificationResult = await verifyAndExecutePayment(paymentTxBase64, priceTinybars);
    } catch (paymentErr: any) {
      console.error("Payment verification failed:", paymentErr);
      return NextResponse.json(
        { error: `Payment failed: ${paymentErr.message || paymentErr}` },
        { status: 400 }
      );
    }

    // 3. Payment succeeded, trigger AI agent execution
    console.log(`x402: Payment settled on-chain (${verificationResult.transactionId}). Triggering agent...`);
    const agentResponse = await executeAgentTask(taskType, prompt);

    // 4. Log audit log to HCS (Hedera Consensus Service) topic
    const promptHash = crypto.createHash("sha256").update(prompt).digest("hex");
    const hcsStatus = await logToHCS({
      taskType,
      promptHash,
      paymentTransactionId: verificationResult.transactionId,
      status: "EXECUTED_SUCCESSFULLY",
    });

    console.log(`x402: Flow completed. HCS Receipt logged: ${hcsStatus}`);

    // 5. Return results to the user
    return NextResponse.json({
      success: true,
      result: agentResponse,
      paymentTransactionId: verificationResult.transactionId,
      hcsStatus,
    });
  } catch (error: any) {
    console.error("Execute API Error:", error);
    return NextResponse.json(
      { error: error.message || "An unexpected error occurred during execution." },
      { status: 500 }
    );
  }
}
