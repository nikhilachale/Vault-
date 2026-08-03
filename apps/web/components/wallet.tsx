"use client";
import { createContext, useContext, useState } from "react";
type WalletState = { connected: boolean; address: string | null; connect(): Promise<void>; disconnect(): void; transact(label: string): Promise<string> };
const Context = createContext<WalletState | null>(null);
export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [address,setAddress]=useState<string|null>(null);
  const value: WalletState = { connected:!!address,address,connect:async()=>{await new Promise(r=>setTimeout(r,350));setAddress("7vAUxjP8Vx9qD3moWn5fTt8KqL2YsH5Z")},disconnect:()=>setAddress(null),transact:async()=>{if(!address) throw new Error("Connect your wallet first");await new Promise(r=>setTimeout(r,900));return "4q7Jp_demo_signature_8K2x"} };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useWallet(){const value=useContext(Context);if(!value)throw new Error("WalletProvider missing");return value}
