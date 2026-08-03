"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mark } from "./icons";
import { useWallet } from "./wallet";
export function Header() {
  const path = usePathname(); const wallet = useWallet();
  return <header><Link className="brand" href="/"><Mark />still here</Link><nav><Link className={path==="/dashboard"?"active":""} href="/dashboard">My vault</Link><Link href="/claim">I&apos;m a beneficiary</Link></nav><button className="wallet" onClick={wallet.connected ? wallet.disconnect : wallet.connect}><span className={wallet.connected?"dot on":"dot"}/>{wallet.connected ? `${wallet.address?.slice(0,4)}…${wallet.address?.slice(-4)}` : "Connect wallet"}</button></header>;
}
