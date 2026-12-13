import type { PostBodyBlock } from "@/db/schema";

/**
 * Testo semplice dell'admin in blocchi: `## ` titolo, `### ` sottotitolo,
 * `- ` voce di elenco, riga vuota tra paragrafi.
 */
export function parseBodyText(input: string): PostBodyBlock[] {
  const blocks: PostBodyBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: "p", text: paragraph.join(" ") });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length > 0) {
      blocks.push({ type: "ul", items: list });
      list = [];
    }
  };

  for (const rawLine of input.replaceAll("\r\n", "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    if (line.startsWith("### ")) {
      flushParagraph();
      flushList();
      blocks.push({ type: "h3", text: line.slice(4).trim() });
    } else if (line.startsWith("## ")) {
      flushParagraph();
      flushList();
      blocks.push({ type: "h2", text: line.slice(3).trim() });
    } else if (/^[-*] /.test(line)) {
      flushParagraph();
      list.push(line.slice(2).trim());
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return blocks;
}

export function bodyToText(blocks: PostBodyBlock[] | null | undefined) {
  if (!blocks) return "";
  return blocks
    .map((block) => {
      if (block.type === "h2") return `## ${block.text}`;
      if (block.type === "h3") return `### ${block.text}`;
      if (block.type === "ul") return block.items.map((item) => `- ${item}`).join("\n");
      return block.text;
    })
    .join("\n\n");
}

export function bodyLength(blocks: PostBodyBlock[]) {
  return blocks.reduce(
    (total, block) =>
      total + (block.type === "ul" ? block.items.join(" ").length : block.text.length),
    0,
  );
}
