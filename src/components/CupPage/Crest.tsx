import Image from "next/image";
import styles from "./CupSubpage.module.css";

function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 || /\d/.test(word));
  const picked = (words.length > 0 ? words : name.split(/\s+/)).slice(0, 2);
  return picked.map((word) => word.charAt(0)).join("").toUpperCase();
}

export function Crest({
  name,
  logo,
  size = "small",
}: {
  name: string;
  logo: string | null | undefined;
  size?: "small" | "medium" | "large";
}) {
  const sizeClass =
    size === "large" ? styles.crestLarge : size === "medium" ? styles.crestMedium : "";
  if (logo) {
    return (
      <Image
        src={logo}
        alt=""
        width={72}
        height={72}
        className={`${styles.crest} ${sizeClass}`}
      />
    );
  }
  return (
    <span className={`${styles.crest} ${styles.crestInitials} ${sizeClass}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
