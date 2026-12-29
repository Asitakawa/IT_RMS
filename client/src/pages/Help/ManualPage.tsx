import { Markdown } from '@/components/ui/markdown';

interface ManualPageProps {
  title: string;
  subtitle: string;
  content: string;
}

/** 手册页通用骨架：标准标题区 + 窄列 markdown 正文 */
export const ManualPage = ({ title, subtitle, content }: ManualPageProps) => (
  <div className="mx-auto w-full max-w-[1300px] px-6 py-10">
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
      <div>
        <h1 className="text-5xl md:text-6xl font-bold tracking-tight">{title}</h1>
        <p className="mt-3 text-base text-muted-foreground">{subtitle}</p>
      </div>
    </header>
    <div className="mt-8">
      <Markdown className="max-w-[860px]">{content}</Markdown>
    </div>
  </div>
);
