import Markdown from "react-markdown";
import type { Components } from "react-markdown";

interface SafeMarkdownProps {
  content: string;
}

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export function sanitizeMarkdownUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return SAFE_PROTOCOLS.has(parsed.protocol) ? parsed.toString() : "";
  } catch {
    return "";
  }
}

const MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children }) => {
    const safeHref = href ? sanitizeMarkdownUrl(href) : "";
    if (!safeHref) {
      return <span>{children}</span>;
    }
    const isExternal = safeHref.startsWith("http:") || safeHref.startsWith("https:");
    return (
      <a
        href={safeHref}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer nofollow" : undefined}
        className="genie-md-link"
      >
        {children}
      </a>
    );
  }
};

export function SafeMarkdown({ content }: SafeMarkdownProps) {
  return (
    <div className="genie-markdown">
      <Markdown
        skipHtml
        disallowedElements={["img", "script", "iframe", "object", "embed", "style", "form", "input"]}
        urlTransform={(url) => sanitizeMarkdownUrl(url)}
        components={MARKDOWN_COMPONENTS}
      >
        {content}
      </Markdown>
    </div>
  );
}

