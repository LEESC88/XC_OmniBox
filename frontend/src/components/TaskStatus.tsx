"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

type Task = {
  id: number;
  service: string;
  method: string;
  status: "queued" | "running" | "finished";
  cancellable: boolean;
  percent?: number;
};

const labels: Record<string, [string, string]> = {
  document: ["文档", "Document"], spreadsheet: ["表格", "Spreadsheet"],
  files: ["文件", "Files"], audio: ["音频", "Audio"], image: ["图像", "Image"],
  daily: ["实用工具", "Utilities"], ocr: ["文字识别", "OCR"],
  pdfToWord: ["PDF 转 Word", "PDF to Word"], wordToPdf: ["Word 转 PDF", "Word to PDF"],
  mergeSheets: ["合并表格", "Merge sheets"], splitSheet: ["拆分表格", "Split sheet"],
  markdownToWord: ["Markdown 转 Word", "Markdown to Word"],
  convertFile: ["音频转码", "Convert audio"], findDuplicates: ["文件查重", "Find duplicates"],
};

export default function TaskStatus({ lang }: { lang: string }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notice, setNotice] = useState("");
  const en = lang === "en";
  useEffect(() => {
    const api = (window as any).electronAPI;
    if (!api?.onTaskState) return;
    const active = new Map<number, Task>();
    const timers = new Map<number, number>();
    function refresh() {
      setTasks(Array.from(active.values()).filter(task => !timers.has(task.id)));
    }
    const unsubscribe = api.onTaskState((task: Task) => {
      const id = task.id;
      if (task.status === "finished") {
        active.delete(id);
        clearTimeout(timers.get(id));
        if (!timers.delete(id)) refresh();
        if (!active.size) setNotice("");
        return;
      }
      if (!active.has(id)) {
        timers.set(id, window.setTimeout(() => {
          timers.delete(id);
          refresh();
        }, 500));
      }
      active.set(id, task);
      if (!timers.has(id)) refresh();
    });
    return () => {
      unsubscribe();
      timers.forEach(timer => clearTimeout(timer));
    };
  }, []);

  if (!tasks.length) return null;
  return (
    <aside aria-label={en ? "Background tasks" : "后台任务"}
      className="fixed right-4 bottom-16 z-50 max-h-[35vh] w-72 max-w-[90vw] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 shadow-lg dark:border-white/10 dark:bg-neutral-900 dark:text-white">
      {tasks.map(task => {
        const label = (labels[task.method] || labels[task.service])?.[en ? 1 : 0] || task.method;
        const status = task.status === "queued" ? (en ? "Queued" : "排队中") : (en ? "Running" : "处理中");
        return (
          <div key={task.id} className="flex items-center gap-2 py-1.5">
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" />
            <span className="flex-1">{label} #{task.id} · {status}
              {typeof task.percent === "number" && " " + Math.round(task.percent) + "%"}
            </span>
            {task.cancellable && (
              <button type="button" className="rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-white/10"
                aria-label={(en ? "Cancel " : "取消") + label + " #" + task.id}
                onClick={async () => {
                  try { await (window as any).electronAPI.cancelTask(task.id); }
                  catch { setNotice(en ? "Could not cancel. Try again." : "取消失败，请重试"); }
                }}>
                {en ? "Cancel" : "取消"}
              </button>
            )}
          </div>
        );
      })}
      {notice && <span role="alert">{notice}</span>}
    </aside>
  );
}
