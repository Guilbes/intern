import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { ExternalLink, safeExternalUrl } from "@/components/shared/external-link";

const INLINE = /(\*\*[^*\n]+\*\*|_[^_\n]+_|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\))/g;

/** Bold, emphasis, code and links. Internal links must be app paths; external ones must be http(s). */
function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
      return <strong key={index}>{inline(part.slice(2, -2))}</strong>;
    if (part.startsWith("_") && part.endsWith("_") && part.length > 2)
      return <em key={index}>{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={index} className="bg-muted rounded px-1 py-0.5 text-[12px]">
          {part.slice(1, -1)}
        </code>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const [, label, href] = link as unknown as [string, string, string];
      if (/^\/[a-z0-9]/i.test(href) && !href.startsWith("//")) {
        return (
          <Link key={index} href={href} className="text-accent underline-offset-2 hover:underline">
            {label}
          </Link>
        );
      }
      const external = safeExternalUrl(href);
      return external ? (
        <ExternalLink key={index} href={external}>
          {label}
        </ExternalLink>
      ) : (
        <Fragment key={index}>{label}</Fragment>
      );
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

type Block = { kind: "p"; lines: string[] } | { kind: "ul" | "ol"; items: string[] };

/**
 * Renders the small subset of Markdown the assistant uses. Text is never interpreted as HTML, so a
 * model reply or stored data cannot inject markup.
 */
export function MessageText({ text }: { text: string }) {
  const blocks: Block[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const last = blocks[blocks.length - 1];
    if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      const item = (bullet ?? numbered)![1] ?? "";
      if (last && last.kind === kind) last.items.push(item);
      else blocks.push({ kind, items: [item] });
    } else if (line.trim() === "") {
      if (last && last.kind === "p" && last.lines.length > 0) blocks.push({ kind: "p", lines: [] });
      else if (last && last.kind !== "p") blocks.push({ kind: "p", lines: [] });
    } else {
      const content = line.replace(/^#{1,6}\s+/, "");
      if (last && last.kind === "p") last.lines.push(content);
      else blocks.push({ kind: "p", lines: [content] });
    }
  }
  return (
    <div className="flex flex-col gap-2 text-[13px] leading-relaxed">
      {blocks.map((block, index) =>
        block.kind === "p" ? (
          block.lines.length > 0 ? (
            <p key={index}>
              {block.lines.map((line, lineIndex) => (
                <Fragment key={lineIndex}>
                  {lineIndex > 0 ? <br /> : null}
                  {inline(line)}
                </Fragment>
              ))}
            </p>
          ) : null
        ) : block.kind === "ul" ? (
          <ul key={index} className="flex list-disc flex-col gap-1 pl-5">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{inline(item)}</li>
            ))}
          </ul>
        ) : (
          <ol key={index} className="flex list-decimal flex-col gap-1 pl-5">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{inline(item)}</li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}
