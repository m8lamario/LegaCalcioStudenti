import Image from "next/image";
import styles from "./CupSubpage.module.css";

/** Pulsante ufficiale Google in italiano: forma, colore e testo non si ridisegnano. */
export function WalletButton({ href }: { href: string }) {
  return (
    <a className={styles.walletLink} href={href} target="_blank" rel="noopener noreferrer">
      <Image
        src="/brand/aggiungi-a-google-wallet.svg"
        alt="Aggiungi a Google Wallet"
        width={306}
        height={48}
        unoptimized
      />
    </a>
  );
}
