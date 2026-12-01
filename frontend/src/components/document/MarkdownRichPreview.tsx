"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import "katex/dist/katex.min.css";
import {
  Copy,
  Check,
  Info,
  Lightbulb,
  AlertCircle,
  AlertTriangle,
  Flame,
  FileText,
} from "lucide-react";

interface MarkdownRichPreviewProps {
  content: string;
  lang: "zh" | "en";
}

type AlertKind = "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";

const ALERT_STYLES: Record<
  AlertKind,
  {
    labelZh: string;
    labelEn: string;
    border: string;
    bg: string;
    title: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  NOTE: {
    labelZh: "备注",
    labelEn: "Note",
    border: "border-blue-500",
    bg: "bg-blue-50/80 dark:bg-blue-950/35",
    title: "text-blue-700 dark:text-blue-300",
    Icon: Info,
  },
  TIP: {
    labelZh: "提示",
    labelEn: "Tip",
    border: "border-emerald-500",
    bg: "bg-emerald-50/80 dark:bg-emerald-950/35",
    title: "text-emerald-700 dark:text-emerald-300",
    Icon: Lightbulb,
  },
  IMPORTANT: {
    labelZh: "重要",
    labelEn: "Important",
    border: "border-purple-500",
    bg: "bg-purple-50/80 dark:bg-purple-950/35",
    title: "text-purple-700 dark:text-purple-300",
    Icon: AlertCircle,
  },
  WARNING: {
    labelZh: "警告",
    labelEn: "Warning",
    border: "border-amber-500",
    bg: "bg-amber-50/85 dark:bg-amber-950/35",
    title: "text-amber-700 dark:text-amber-300",
    Icon: AlertTriangle,
  },
  CAUTION: {
    labelZh: "注意",
    labelEn: "Caution",
    border: "border-rose-500",
    bg: "bg-rose-50/85 dark:bg-rose-950/35",
    title: "text-rose-700 dark:text-rose-300",
    Icon: Flame,
  },
};

function extractPlainText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractPlainText).join("");
  if (React.isValidElement(node) && node.props) {
    return extractPlainText((node.props as { children?: React.ReactNode }).children);
  }
  return "";
}

/**
 * 轻量 Remark AST 插件：安全将 `==高亮文本==` 解析为语义 <mark> 标签（仅遍历正文文本节点，自动跳过代码块与行内代码）
 */
function remarkHighlightMark() {
  type MdNode = {
    type: string;
    value?: string;
    children?: MdNode[];
    data?: Record<string, unknown>;
  };

  const visit = (node: MdNode) => {
    if (!node || !Array.isArray(node.children)) return;
    if (node.type === "code" || node.type === "inlineCode") return;

    const nextChildren: MdNode[] = [];
    for (const child of node.children) {
      if (child.type === "text" && typeof child.value === "string" && child.value.includes("==")) {
        const regex = /==([^=\n]+)==/g;
        let lastIdx = 0;
        let match: RegExpExecArray | null;
        let matched = false;
        while ((match = regex.exec(child.value)) !== null) {
          matched = true;
          if (match.index > lastIdx) {
            nextChildren.push({ type: "text", value: child.value.slice(lastIdx, match.index) });
          }
          nextChildren.push({
            type: "markHighlight",
            data: { hName: "mark" },
            children: [{ type: "text", value: match[1] }],
          });
          lastIdx = match.index + match[0].length;
        }
        if (matched) {
          if (lastIdx < child.value.length) {
            nextChildren.push({ type: "text", value: child.value.slice(lastIdx) });
          }
          continue;
        }
      }
      visit(child);
      nextChildren.push(child);
    }
    node.children = nextChildren;
  };

  return (tree: MdNode) => {
    visit(tree);
  };
}

function stripAlertMarker(children: React.ReactNode, markerRegex: RegExp): React.ReactNode {
  let stripped = false;
  const walk = (node: React.ReactNode): React.ReactNode => {
    if (stripped) return node;
    if (typeof node === "string") {
      if (markerRegex.test(node)) {
        stripped = true;
        return node.replace(markerRegex, "").replace(/^\s+/, "");
      }
      return node;
    }
    if (Array.isArray(node)) {
      return node.map((item, idx) => <React.Fragment key={idx}>{walk(item)}</React.Fragment>);
    }
    if (React.isValidElement<{ children?: React.ReactNode }>(node) && node.props?.children) {
      return React.cloneElement(node, {
        ...node.props,
        children: walk(node.props.children),
      });
    }
    return node;
  };
  return walk(children);
}

function CodeBlockPre({
  children,
  lang,
}: {
  children?: React.ReactNode;
  lang: "zh" | "en";
}) {
  const [copied, setCopied] = useState(false);

  const codeChild = React.Children.toArray(children).find((c) =>
    React.isValidElement(c)
  ) as React.ReactElement<{ className?: string; children?: React.ReactNode }> | undefined;

  const className = codeChild?.props?.className || "";
  const langMatch = /language-([a-zA-Z0-9_+-]+)/.exec(className);
  const codeLang = langMatch ? langMatch[1] : "text";
  const rawCode = extractPlainText(codeChild ? codeChild.props.children : children).replace(/\n$/, "");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (_) {}
  };

  return (
    <div className="my-4 rounded-2xl overflow-hidden border border-coconut-200/90 dark:border-darkbg-border bg-[#F8F5F0] dark:bg-[#191614] shadow-xs">
      <div className="px-4 py-2 bg-coconut-100/80 dark:bg-[#221E1B] border-b border-coconut-200/70 dark:border-darkbg-border flex items-center justify-between">
        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-coconut-600 dark:text-darkbg-muted">
          {codeLang}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          data-copy-code="true"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/80 hover:bg-white dark:bg-darkbg-card dark:hover:bg-darkbg-subtle text-coconut-700 dark:text-darkbg-text border border-coconut-200/70 dark:border-darkbg-border transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-500" />
              <span>{lang === "en" ? "Copied" : "已复制"}</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>{lang === "en" ? "Copy" : "复制"}</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-xs sm:text-[13px] leading-relaxed font-mono text-coconut-950 dark:text-stone-100">
        {children}
      </pre>
    </div>
  );
}

export default function MarkdownRichPreview({ content, lang }: MarkdownRichPreviewProps) {
  if (!content.trim()) {
    return (
      <div className="py-24 text-center text-coconut-400 dark:text-darkbg-muted text-xs sm:text-sm space-y-2">
        <FileText className="w-8 h-8 mx-auto opacity-50" />
        <p>
          {lang === "en"
            ? "Paste or type Markdown on the left to preview formulas, tables, code blocks, and GitHub alerts"
            : "请在左侧输入或粘贴 Markdown，此处将实时渲染表格、公式、高亮代码与提示卡片"}
        </p>
      </div>
    );
  }

  return (
    <div className="markdown-rich-preview text-coconut-900 dark:text-darkbg-text text-sm leading-7 space-y-3">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath, remarkHighlightMark]}
        rehypePlugins={[rehypeKatex, [rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          mark: ({ children }) => (
            <mark className="px-1 py-0.5 mx-0.5 rounded bg-amber-200/75 dark:bg-amber-500/30 text-coconut-950 dark:text-amber-100 font-medium">
              {children}
            </mark>
          ),
          h1: ({ children }) => (
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-coconut-950 dark:text-white pb-2 mt-2 mb-3 border-b border-coconut-200/80 dark:border-darkbg-border">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-lg sm:text-xl font-bold text-coconut-950 dark:text-white mt-6 mb-2.5 pb-1.5 border-b border-coconut-200/50 dark:border-darkbg-border/60">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-base sm:text-lg font-bold text-coconut-900 dark:text-stone-100 mt-5 mb-2">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-sm sm:text-base font-bold text-coconut-900 dark:text-stone-200 mt-4 mb-1.5">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p className="text-sm leading-7 text-coconut-800 dark:text-stone-200 my-2.5">
              {children}
            </p>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent font-medium"
            >
              {children}
            </a>
          ),
          ul: ({ children, className }) => {
            const isTask = className?.includes("contains-task-list");
            return (
              <ul
                className={`my-2.5 space-y-1.5 text-sm text-coconut-800 dark:text-stone-200 ${
                  isTask ? "list-none pl-1" : "list-disc pl-6"
                }`}
              >
                {children}
              </ul>
            );
          },
          ol: ({ children }) => (
            <ol className="my-2.5 pl-6 space-y-1.5 list-decimal text-sm text-coconut-800 dark:text-stone-200">
              {children}
            </ol>
          ),
          li: ({ children, className }) => {
            const isTaskItem = className?.includes("task-list-item");
            return (
              <li className={isTaskItem ? "flex items-start gap-2 leading-7" : "leading-7"}>
                {children}
              </li>
            );
          },
          input: ({ type, checked }) => {
            if (type === "checkbox") {
              return (
                <input
                  type="checkbox"
                  checked={Boolean(checked)}
                  readOnly
                  className="mt-1.5 w-4 h-4 rounded accent-orange-600 pointer-events-none flex-shrink-0"
                />
              );
            }
            return <input type={type} readOnly />;
          },
          hr: () => <hr className="my-5 border-coconut-200/80 dark:border-darkbg-border" />,
          blockquote: ({ children }) => {
            const plain = extractPlainText(children).trimStart();
            const alertMatch = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i.exec(plain);
            if (alertMatch) {
              const kind = alertMatch[1].toUpperCase() as AlertKind;
              const meta = ALERT_STYLES[kind];
              const IconComp = meta.Icon;
              const cleanedChildren = stripAlertMarker(
                children,
                new RegExp(`\\[!${alertMatch[1]}\\]\\s*`, "i")
              );
              return (
                <div
                  data-md-alert={kind.toLowerCase()}
                  className={`my-3.5 px-4 py-3 rounded-2xl border-l-4 ${meta.border} ${meta.bg}`}
                >
                  <div className={`flex items-center gap-2 font-bold text-xs uppercase tracking-wider mb-1 ${meta.title}`}>
                    <IconComp className="w-4 h-4 flex-shrink-0" />
                    <span>{lang === "en" ? meta.labelEn : meta.labelZh}</span>
                  </div>
                  <div className="text-sm text-coconut-800 dark:text-stone-200 [&>p]:my-1">
                    {cleanedChildren}
                  </div>
                </div>
              );
            }

            return (
              <blockquote className="my-3.5 pl-4 pr-3 py-2 border-l-4 border-coconut-300 dark:border-stone-600 bg-coconut-50/70 dark:bg-darkbg-card/60 rounded-r-xl text-coconut-700 dark:text-stone-300 italic [&>p]:my-1">
                {children}
              </blockquote>
            );
          },
          pre: ({ children }) => <CodeBlockPre lang={lang}>{children}</CodeBlockPre>,
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className && /language-|hljs/.test(className));
            if (isBlock) {
              return (
                <code className={className} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="px-1.5 py-0.5 mx-0.5 rounded-md bg-coconut-100/90 dark:bg-[#2A2420] text-orange-800 dark:text-amber-300 font-mono text-[12px] border border-coconut-200/70 dark:border-darkbg-border"
                {...props}
              >
                {children}
              </code>
            );
          },
          table: ({ children }) => (
            <div className="my-4 w-full overflow-x-auto rounded-2xl border border-coconut-200/90 dark:border-darkbg-border shadow-2xs">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-coconut-100/90 dark:bg-[#25211E] text-coconut-950 dark:text-white border-b border-coconut-200 dark:border-darkbg-border">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-coconut-200/60 dark:divide-darkbg-border/60 bg-white dark:bg-darkbg-card">
              {children}
            </tbody>
          ),
          tr: ({ children }) => (
            <tr className="even:bg-coconut-50/50 dark:even:bg-darkbg-subtle/40 hover:bg-amber-50/40 dark:hover:bg-darkbg-subtle/70 transition-colors">
              {children}
            </tr>
          ),
          th: ({ children, style }) => (
            <th
              style={style}
              className="px-3.5 py-2.5 font-bold whitespace-nowrap text-coconut-950 dark:text-white"
            >
              {children}
            </th>
          ),
          td: ({ children, style }) => (
            <td style={style} className="px-3.5 py-2.5 text-coconut-800 dark:text-stone-200 align-top">
              {children}
            </td>
          ),
          img: ({ src, alt }) => (
            <img
              src={src}
              alt={alt || ""}
              className="my-3 max-w-full rounded-xl border border-coconut-200/80 dark:border-darkbg-border shadow-xs"
            />
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
