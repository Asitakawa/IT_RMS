import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { TODO_STAGES, usePersonalTodos } from '../../hooks/use-personal-todos';

export default function MyTodos() {
  const { data, isLoading, isError, refetch } = usePersonalTodos();
  const [params] = useSearchParams();
  const selected = TODO_STAGES.find(name => params.get('stage') === name);
  const items = selected ? data?.filter(item => item.stage === selected) : data;
  return (
    <div className="gate-page gate-stack">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="gate-page-title">{selected ?? '我的待办'}{items ? ' · ' + items.length : ''}</h1>
        {selected && <Link to="/todos" className="text-sm text-violet hover:underline">查看全部待办</Link>}
      </header>
      {isLoading && <p>正在加载待办…</p>}
      {isError && <button onClick={() => void refetch()}>加载失败，点击重试</button>}
      {items?.length === 0 && <p>当前列表没有待办，已处理的需求会自动移出。</p>}
      <div className="divide-y overflow-hidden rounded-lg bg-card shadow-sm">
        {items?.map(item => (
          <Link key={item.stage + item.id} to={'/demands/' + item.id}
            className="flex items-center gap-3 p-4 hover:bg-muted">
            <span className="shrink-0 rounded bg-primary/10 px-2 py-1 text-xs text-primary">{item.stage}</span>
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium">{item.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{item.no}{item.launch && ' · 计划上线 ' + item.launch}</p>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
      </div>
    </div>
  );
}
