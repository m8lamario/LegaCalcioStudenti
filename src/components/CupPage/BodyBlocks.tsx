import type { PostBodyBlock } from "@/db/schema";

export function BodyBlocks({ blocks }: { blocks: PostBodyBlock[] }) {
  return blocks.map((block, index) => {
    const key = `${block.type}-${index}`;
    if (block.type === "h2") return <h2 key={key}>{block.text}</h2>;
    if (block.type === "h3") return <h3 key={key}>{block.text}</h3>;
    if (block.type === "ul") {
      return (
        <ul key={key}>
          {block.items.map((item, itemIndex) => (
            <li key={`${item}-${itemIndex}`}>{item}</li>
          ))}
        </ul>
      );
    }
    return <p key={key}>{block.text}</p>;
  });
}
