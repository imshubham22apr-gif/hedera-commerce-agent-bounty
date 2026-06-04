"use client";

import { useState, useEffect, useRef } from "react";
import { 
  Wallet, 
  Terminal as TerminalIcon, 
  ArrowRight, 
  Code, 
  Compass, 
  FileText, 
  RefreshCw, 
  Copy, 
  CheckCircle, 
  ExternalLink, 
  AlertTriangle,
  Play,
  HelpCircle,
  Database
} from "lucide-react";

interface LogEntry {
  time: string;
  prefix: "info" | "payment" | "success" | "error";
  text: string;
}

interface HcsFeedItem {
  timestamp: string;
  taskType: string;
  txId: string;
  promptHash: string;
}

export default function Home() {
  // Session Wallet state
  const [wallet, setWallet] = useState<{ accountId: string; privateKey: string; evmAddress: string } | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  
  // Custom Wallet Input state (for users who want to use their own credentials)
  const [customKey, setCustomKey] = useState("");
  const [customAccountId, setCustomAccountId] = useState("");
  const [showCustomInput, setShowCustomInput] = useState(false);

  // Playground state
  const [selectedService, setSelectedService] = useState<"code_refactor" | "travel_planner" | "smart_summarizer">("code_refactor");
  const [promptInput, setPromptInput] = useState("");
  const [result, setResult] = useState("");
  const [hcsFeed, setHcsFeed] = useState<HcsFeedItem[]>([]);
  
  // Console logging state
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  // Loader states
  const [isGeneratingWallet, setIsGeneratingWallet] = useState(false);
  const [isFundingWallet, setIsFundingWallet] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Initialize with welcome logs
  useEffect(() => {
    addLog("info", "ApexPay AI Gateway Session Initialized.");
    addLog("info", "Ready to process invisible micropayments using x402 Payment Scheme.");
    addLog("info", "Select a service or create a session wallet to begin.");
    
    // Load existing wallet from sessionStorage if present
    const cachedWallet = sessionStorage.getItem("apex_wallet");
    const cachedBalance = sessionStorage.getItem("apex_balance");
    if (cachedWallet) {
      try {
        const parsed = JSON.parse(cachedWallet);
        setWallet(parsed);
        if (cachedBalance) setBalance(parseFloat(cachedBalance));
        addLog("success", `Restored cached Session Wallet: ${parsed.accountId}`);
      } catch (e) {
        sessionStorage.removeItem("apex_wallet");
      }
    }
  }, []);

  // Scroll to bottom of terminal when logs update
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  // Log helper
  const addLog = (prefix: "info" | "payment" | "success" | "error", text: string) => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev, { time, prefix, text }]);
  };

  // 1. Generate & fund a temporary wallet
  const handleCreateSessionWallet = async () => {
    setIsGeneratingWallet(true);
    addLog("info", "Generating local secp256k1 ECDSA private key pair...");
    
    try {
      // Dynamically import Hedera SDK to bypass SSR build failures
      const { PrivateKey } = await import("@hiero-ledger/sdk");
      
      // Generate key pair
      const privateKey = PrivateKey.generateECDSA();
      const publicKey = privateKey.publicKey;
      const evmAddress = "0x" + publicKey.toEvmAddress();

      addLog("info", `Local key generated. EVM Address: ${evmAddress.substring(0, 10)}...`);
      addLog("payment", "Requesting funding & registration from faucet backend...");
      
      setIsFundingWallet(true);
      
      // Request faucet to transfer 5 HBAR to this EVM address. 
      // The faucet will execute the transfer (which automatically creates the hollow account)
      // and query mirror node to return the resolved Account ID (0.0.xxxxx).
      const res = await fetch("/api/agent/faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evmAddress }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Faucet funding failed.");
      }

      const data = await res.json();
      const newWallet = {
        accountId: data.accountId,
        privateKey: privateKey.toString(),
        evmAddress,
      };

      setWallet(newWallet);
      setBalance(data.newBalance);
      
      // Cache credentials
      sessionStorage.setItem("apex_wallet", JSON.stringify(newWallet));
      sessionStorage.setItem("apex_balance", data.newBalance.toString());

      addLog("success", `Hbar Faucet transfer confirmed.`);
      addLog("success", `Session Wallet registered on-chain: ${data.accountId}`);
      addLog("success", `Balance: ${data.newBalance} HBAR`);

    } catch (error: any) {
      console.error(error);
      addLog("error", `Wallet setup failed: ${error.message || error}`);
    } finally {
      setIsGeneratingWallet(false);
      setIsFundingWallet(false);
    }
  };

  // 2. Refill session wallet balance
  const handleRefillWallet = async () => {
    if (!wallet) return;
    setIsFundingWallet(true);
    addLog("payment", `Requesting faucet refill for ${wallet.accountId}...`);

    try {
      const res = await fetch("/api/agent/faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: wallet.accountId }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Refill request failed.");
      }

      const data = await res.json();
      setBalance(data.newBalance);
      sessionStorage.setItem("apex_balance", data.newBalance.toString());
      
      addLog("success", `Refilled 2 HBAR successfully. New Balance: ${data.newBalance} HBAR`);
    } catch (error: any) {
      addLog("error", `Refill failed: ${error.message || error}`);
    } finally {
      setIsFundingWallet(false);
    }
  };

  // 3. Connect/Use custom private key
  const handleImportCustomWallet = async () => {
    if (!customKey || !customAccountId) {
      alert("Please fill in both Private Key and Account ID");
      return;
    }
    
    try {
      addLog("info", `Importing custom wallet: ${customAccountId}...`);
      const { PrivateKey } = await import("@hiero-ledger/sdk");
      
      // Validate key format
      const privKey = PrivateKey.fromStringECDSA(customKey);
      const evmAddress = "0x" + privKey.publicKey.toEvmAddress();

      const newWallet = {
        accountId: customAccountId,
        privateKey: customKey,
        evmAddress,
      };

      setWallet(newWallet);
      addLog("success", `Custom wallet imported: ${customAccountId}`);
      
      // Update balance
      addLog("info", "Querying account balance...");
      const balanceRes = await fetch(`/api/agent/faucet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: customAccountId }), // Just runs faucet/balance lookup
      });
      
      if (balanceRes.ok) {
        const data = await balanceRes.json();
        setBalance(data.newBalance);
        sessionStorage.setItem("apex_balance", data.newBalance.toString());
        addLog("success", `Current Balance: ${data.newBalance} HBAR`);
      } else {
        setBalance(0);
      }
      
      sessionStorage.setItem("apex_wallet", JSON.stringify(newWallet));
      setShowCustomInput(false);
    } catch (e: any) {
      addLog("error", `Invalid key: ${e.message || e}`);
    }
  };

  // 4. Reset Wallet / Logout
  const handleDisconnectWallet = () => {
    sessionStorage.clear();
    setWallet(null);
    setBalance(null);
    addLog("info", "Session Wallet disconnected. Cleared session cache.");
  };

  // 5. Submit transaction & get result (x402 Flow)
  const handleSubmitPrompt = async () => {
    if (!wallet) {
      alert("Please connect or generate a Session Wallet first!");
      return;
    }
    if (!promptInput.trim()) {
      alert("Please enter a prompt!");
      return;
    }

    setIsLoading(true);
    setResult("");
    addLog("info", `Submitting prompt for ${selectedService}...`);

    try {
      // Step A: Send request without payment
      addLog("payment", `POST /api/agent/execute sent...`);
      const res = await fetch("/api/agent/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskType: selectedService, prompt: promptInput }),
      });

      // Step B: Intercept 402 Payment Required
      if (res.status === 402) {
        addLog("payment", "402 Payment Required intercepted.");
        const payReq = await res.json();
        
        const priceTinybars = parseInt(res.headers.get("x-payment-price") || "0");
        const destination = res.headers.get("x-payment-destination") || "";
        const priceHbar = parseFloat(res.headers.get("x-payment-price") || "0") / 100_000_000;
        
        addLog("payment", `Payment Requested: ${priceHbar} HBAR to merchant (${destination})`);
        
        // Dynamically import Hedera SDK
        const { 
          Client, 
          TransferTransaction, 
          Hbar, 
          PrivateKey, 
          AccountId, 
          TransactionId 
        } = await import("@hiero-ledger/sdk");

        addLog("payment", "Constructing Hedera TransferTransaction...");

        // Create client locally in browser just to set up node network details and serialize
        const tempClient = Client.forTestnet();
        
        // Construct transaction
        const tx = new TransferTransaction()
          .addHbarTransfer(wallet.accountId, new Hbar(-priceHbar))
          .addHbarTransfer(destination, new Hbar(priceHbar))
          .setTransactionId(TransactionId.generate(wallet.accountId))
          .setNodeAccountIds([new AccountId(3)]) // Default Node 3
          .setMaxTransactionFee(new Hbar(2));

        // Freeze transaction with client (sets consensus node details)
        await tx.freezeWith(tempClient);

        addLog("payment", "Signing transaction with Session Private Key (100% Client-side)...");
        const signedTx = await tx.sign(PrivateKey.fromStringECDSA(wallet.privateKey));

        // Serialize to bytes & encode to base64
        const txBytes = signedTx.toBytes();
        
        // Base64 helper compatible with client-side
        const binary = Array.from(txBytes).map(b => String.fromCharCode(b)).join("");
        const txBase64 = window.btoa(binary);

        addLog("payment", "Resubmitting API request with payment header (x-payment-transaction)...");

        // Step C: Retry the request with the signed transaction in the headers
        const retryRes = await fetch("/api/agent/execute", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-payment-transaction": txBase64
          },
          body: JSON.stringify({ taskType: selectedService, prompt: promptInput }),
        });

        if (!retryRes.ok) {
          const errData = await retryRes.json();
          throw new Error(errData.error || "Execution failed after payment.");
        }

        const successData = await retryRes.json();
        
        // Success logs
        addLog("success", `Payment Verified On-Chain! Transaction ID: ${successData.paymentTransactionId}`);
        addLog("info", "Invoking Hedera Agent with Google Gemini 1.5 Pro...");
        
        setResult(successData.result);
        addLog("success", `Agent Execution Complete. HCS Status: ${successData.hcsStatus}`);

        // Add to HCS log list
        const promptHash = window.btoa(promptInput).substring(0, 16) + "..."; // Dummy hash for display
        setHcsFeed((prev) => [
          {
            timestamp: new Date().toLocaleTimeString(),
            taskType: selectedService,
            txId: successData.paymentTransactionId,
            promptHash: promptHash,
          },
          ...prev,
        ]);

        // Trigger balance update in background
        setTimeout(queryWalletBalance, 2000);

      } else if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Execution failed.");
      } else {
        // Handled case where no payment was required (unlikely)
        const data = await res.json();
        setResult(data.result);
        addLog("success", "Execution completed without payment request.");
      }

    } catch (error: any) {
      console.error(error);
      addLog("error", `Execution failed: ${error.message || error}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch balance helper
  const queryWalletBalance = async () => {
    if (!wallet) return;
    try {
      const res = await fetch("/api/agent/faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: wallet.accountId }), // This route fetches balance too
      });
      if (res.ok) {
        const data = await res.json();
        setBalance(data.newBalance);
        sessionStorage.setItem("apex_balance", data.newBalance.toString());
      }
    } catch (e) {
      // ignore
    }
  };

  // Utilities: Copy address
  const copyAddress = () => {
    if (!wallet) return;
    navigator.clipboard.writeText(wallet.accountId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="app-container">
      {/* Header spanning entire width */}
      <header className="app-header">
        <div className="logo-section">
          <h1>
            <Database size={32} /> ApexPay AI
          </h1>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <span className="badge-tag">Hiero SDK v2.84</span>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div className="pulse-dot"></div>
            <span style={{ fontSize: "0.85rem", color: "var(--text-muted)", fontWeight: 500 }}>Hedera Testnet</span>
          </div>
        </div>
      </header>

      {/* Sidebar (Left Column) */}
      <aside className="sidebar">
        {/* Wallet Panel */}
        <div className="glass-panel wallet-card active">
          <h3 className="card-title">
            <Wallet size={20} color="var(--color-primary)" /> Session Wallet
          </h3>
          
          {!wallet ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                Generate a secure, single-session temporary Hedera testnet wallet. 
                Our backend faucet will pre-fund it with 2 HBAR so you can test the services immediately.
              </p>
              
              <button 
                className="btn btn-primary"
                onClick={handleCreateSessionWallet}
                disabled={isGeneratingWallet}
              >
                {isGeneratingWallet ? (
                  <>
                    <div className="spinner"></div> Generating...
                  </>
                ) : (
                  "Create Session Wallet"
                )}
              </button>

              <button 
                className="btn btn-secondary"
                onClick={() => setShowCustomInput(!showCustomInput)}
              >
                Use Custom Private Key
              </button>

              {showCustomInput && (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "0.5rem" }}>
                  <input 
                    type="text" 
                    placeholder="Hedera Account ID (e.g. 0.0.123)"
                    className="address-row"
                    style={{ width: "100%", fontFamily: "var(--font-sans)", textTransform: "none" }}
                    value={customAccountId}
                    onChange={(e) => setCustomAccountId(e.target.value)}
                  />
                  <input 
                    type="password" 
                    placeholder="Private Key (ECDSA Hex)"
                    className="address-row"
                    style={{ width: "100%", fontFamily: "var(--font-sans)", textTransform: "none" }}
                    value={customKey}
                    onChange={(e) => setCustomKey(e.target.value)}
                  />
                  <button 
                    className="btn btn-primary"
                    onClick={handleImportCustomWallet}
                  >
                    Import Wallet
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="wallet-info">
              <div>
                <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Account ID</span>
                <div className="address-row">
                  <span className="address-text">{wallet.accountId}</span>
                  <button className="copy-btn" onClick={copyAddress}>
                    {copied ? <CheckCircle size={14} color="var(--color-success)" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>

              <div className="balance-row">
                <div>
                  <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Available Balance</span>
                  <div className="balance-value">
                    {balance !== null ? balance.toFixed(2) : "0.00"}
                    <span className="balance-ticker">HBAR</span>
                  </div>
                </div>
                <button 
                  className="copy-btn" 
                  onClick={handleRefillWallet} 
                  disabled={isFundingWallet}
                  title="Request 2 HBAR faucet refill"
                >
                  <RefreshCw size={16} className={isFundingWallet ? "spinner" : ""} />
                </button>
              </div>

              <div className="faucet-box">
                <span className="faucet-box-title">Web2 Friction Deleted</span>
                <span className="faucet-box-desc">
                  This wallet handles all billing handshakes in the background. Simply type and submit prompts.
                </span>
              </div>

              <button 
                className="btn btn-secondary" 
                onClick={handleDisconnectWallet}
                style={{ marginTop: "0.5rem", padding: "0.5rem" }}
              >
                Disconnect Wallet
              </button>
            </div>
          )}
        </div>

        {/* HCS Log Panel */}
        <div className="glass-panel hcs-panel">
          <h3 className="card-title">
            <RefreshCw size={20} color="var(--color-success)" /> HCS Audit receipts
          </h3>
          <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
            Public receipts recorded on the Hedera Consensus Service (HCS) topic in real-time.
          </p>

          <div className="hcs-feed">
            {hcsFeed.length === 0 ? (
              <p style={{ fontSize: "0.8rem", color: "var(--text-dark)", textAlign: "center", marginTop: "2rem" }}>
                No receipts recorded yet. Run a prompt to trigger an HCS record.
              </p>
            ) : (
              hcsFeed.map((item, index) => (
                <div key={index} className="hcs-item">
                  <div className="hcs-header">
                    <span>Topic Log Receipt</span>
                    <span>{item.timestamp}</span>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-muted)" }}>Service:</span>{" "}
                    <span style={{ fontWeight: 600 }}>{item.taskType.toUpperCase()}</span>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-muted)" }}>Prompt Hash:</span>{" "}
                    <span className="hcs-hash">{item.promptHash}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.25rem" }}>
                    <a 
                      href={`https://hashscan.io/testnet/transaction/${item.txId}`} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="hcs-tx"
                      style={{ display: "flex", alignItems: "center", gap: "0.25rem", textDecoration: "none" }}
                    >
                      Verify on HashScan <ExternalLink size={10} />
                    </a>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area (Right Column) */}
      <main className="main-content">
        {/* Service Selector */}
        <div>
          <h2 className="services-title">Select API Microservice</h2>
          <div className="services-grid">
            {/* Service 1: Code Refactor */}
            <div 
              className={`glass-panel service-card ${selectedService === "code_refactor" ? "selected" : ""}`}
              onClick={() => setSelectedService("code_refactor")}
            >
              <div>
                <div className="service-icon">
                  <Code size={24} />
                </div>
                <div className="service-name">Code Optimizer</div>
                <div className="service-desc">Refactor or translate software code blocks for efficiency and safety.</div>
              </div>
              <div className="service-price">
                <span>API Cost:</span>
                <span className="service-price-value">1 HBAR</span>
              </div>
            </div>

            {/* Service 2: Travel Planner */}
            <div 
              className={`glass-panel service-card ${selectedService === "travel_planner" ? "selected" : ""}`}
              onClick={() => setSelectedService("travel_planner")}
            >
              <div>
                <div className="service-icon">
                  <Compass size={24} />
                </div>
                <div className="service-name">Travel Planner</div>
                <div className="service-desc">Generate personalized daily itineraries for any destination in the world.</div>
              </div>
              <div className="service-price">
                <span>API Cost:</span>
                <span className="service-price-value">2 HBAR</span>
              </div>
            </div>

            {/* Service 3: Text Summarizer */}
            <div 
              className={`glass-panel service-card ${selectedService === "smart_summarizer" ? "selected" : ""}`}
              onClick={() => setSelectedService("smart_summarizer")}
            >
              <div>
                <div className="service-icon">
                  <FileText size={24} />
                </div>
                <div className="service-name">Smart Summarizer</div>
                <div className="service-desc">Condense large bodies of text into clean action-oriented summaries.</div>
              </div>
              <div className="service-price">
                <span>API Cost:</span>
                <span className="service-price-value">1 HBAR</span>
              </div>
            </div>
          </div>
        </div>

        {/* Playground Area */}
        <div className="glass-panel playground-section">
          <div className="input-area">
            <h3 style={{ fontSize: "1.1rem" }}>Service Playground Input</h3>
            <textarea
              className="textarea-field"
              placeholder={
                selectedService === "code_refactor" 
                  ? "Paste your Python / JS code here to optimize..." 
                  : selectedService === "travel_planner"
                  ? "Enter destination and duration (e.g. Kyoto, Japan - 4 Days, historical sightseeing)..."
                  : "Paste text or a URL article here to summarize..."
              }
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
            />
            <button
              className="btn btn-primary"
              onClick={handleSubmitPrompt}
              disabled={isLoading || !wallet || !promptInput.trim()}
              style={{ width: "fit-content", alignSelf: "flex-end" }}
            >
              {isLoading ? (
                <>
                  <div className="spinner"></div> Executing Agent...
                </>
              ) : (
                <>
                  <Play size={16} /> Run Service
                </>
              )}
            </button>
          </div>

          {/* Console Output (Terminal simulation) */}
          <div className="terminal-console">
            <div className="terminal-header">
              <div className="terminal-dots">
                <div className="terminal-dot red"></div>
                <div className="terminal-dot yellow"></div>
                <div className="terminal-dot green"></div>
              </div>
              <span style={{ fontSize: "0.75rem" }}>x402_facilitator_client.log</span>
              <TerminalIcon size={14} />
            </div>
            <div className="terminal-body">
              {logs.map((log, index) => (
                <div key={index} className="log-line">
                  <span className="log-time">[{log.time}]</span>
                  <span className={`log-prefix ${log.prefix}`}>{log.prefix.toUpperCase()}:</span>
                  <span className="log-msg">{log.text}</span>
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>
          </div>

          {/* AI Response Output */}
          {result && (
            <div className="output-panel">
              <h3 className="output-title">
                <CheckCircle size={20} color="var(--color-success)" /> AI Agent Output Result
              </h3>
              <div className="output-content">{result}</div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
