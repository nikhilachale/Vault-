import type { Metadata } from "next";
import "./globals.css";
import { WalletProvider } from "@/components/wallet";
import { Header } from "@/components/header";

export const metadata: Metadata = { title: "Still Here — Inactivity vaults", description: "A transparent, non-custodial inactivity vault on Solana." };
export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><WalletProvider><Header />{children}</WalletProvider></body></html>;
}
