import { NextResponse } from "next/server";
import { fundSessionWallet, getAccountBalance } from "@/lib/hedera";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { accountId, evmAddress } = body;
    const target = accountId || evmAddress;

    if (!target) {
      return NextResponse.json(
        { error: "Missing accountId or evmAddress parameter." },
        { status: 400 }
      );
    }

    // Fund the session wallet (resolves Account ID if it was an EVM address)
    const { status, accountId: resolvedAccountId } = await fundSessionWallet(target, 2);

    // Fetch new balance
    const newBalance = await getAccountBalance(resolvedAccountId);

    return NextResponse.json({
      success: true,
      message: `Funded 2 HBAR successfully.`,
      status,
      accountId: resolvedAccountId,
      newBalance
    });
  } catch (error: any) {
    console.error("Faucet Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fund session wallet." },
      { status: 500 }
    );
  }
}
