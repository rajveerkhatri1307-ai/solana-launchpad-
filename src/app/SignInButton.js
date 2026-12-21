"use client";

import React, { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ShieldCheck, LogIn, LogOut } from "lucide-react";

export default function SignInButton() {
  const { publicKey, signMessage, disconnect } = useWallet();
  const [signedInAddr, setSignedInAddr] = useState("");
  const [signing, setSigning] = useState(false);

  const addr = publicKey ? publicKey.toString() : "";

  useEffect(() => {
    if (!addr) {
      setSignedInAddr("");
      return;
    }
    const saved = localStorage.getItem("pump_royal_verified_wallet") || "";
    setSignedInAddr(saved === addr ? addr : "");
  }, [addr]);

  const handleSignIn = async () => {
    if (!addr || !signMessage) return alert("Your wallet does not support message signing.");
    setSigning(true);
    try {
      const msg = new TextEncoder().encode(
        `Sign in to CreateCrypto\nWallet: ${addr}\nTimestamp: ${new Date().toISOString()}`
      );
      await signMessage(msg);
      localStorage.setItem("pump_royal_verified_wallet", addr);
      setSignedInAddr(addr);
    } catch {
      alert("Sign-in cancelled.");
    } finally {
      setSigning(false);
    }
  };

  const handleSignOut = () => {
    localStorage.removeItem("pump_royal_verified_wallet");
    setSignedInAddr("");
    disconnect();
  };

  if (!addr) return null;

  return signedInAddr ? (
    <button
      type="button"
      onClick={handleSignOut}
      title="Verified Creator — Click to Sign Out"
      className="inline-flex items-center gap-1.5 bg-emerald-500/15 hover:bg-red-500/20 border border-emerald-500/50 hover:border-red-400 text-emerald-300 hover:text-red-300 font-bold text-xs px-3 py-2 rounded-xl transition"
    >
      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
      <span className="hidden sm:inline">Verified</span>
      <LogOut className="w-3 h-3 opacity-70" />
    </button>
  ) : (
    <button
      type="button"
      onClick={handleSignIn}
      disabled={signing}
      className="inline-flex items-center gap-1.5 bg-yellow-400 hover:bg-yellow-300 text-black font-black text-xs px-3 py-2 rounded-xl transition"
    >
      <LogIn className="w-3.5 h-3.5" />
      <span>{signing ? "Signing..." : "Sign In"}</span>
    </button>
  );
}
