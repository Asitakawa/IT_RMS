import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { apiRequest } from '../../api/request';

interface Todo { id: string; no: string; title: string; stage: string; launch: string | null }

export default function MyTodos() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['daily-digest', 'mine'],
    queryFn: () => apiRequest<Todo[]>({ url: '/api/daily-digest/mine', method: 'GET' }),
    refetchOnMount: 'always',
  });
  return (
    <section className="rise mx-auto w-full max-w-[960px] px-4 py-8">
      <h1 className="mb-5 border-b pb-4 text-xl font-bold">我的待办{data ? ' · ' + data.length : ''}</h1>
      {isLoading && <p>正在加载待办…</p>}
      {isError && <button onClick={() => void refetch()}>加载失败，点击重试</button>}
      {data?.length === 0 && <p className="rounded-lg border border-dashed bg-card px-4 py-12 text-center text-sm text-muted-foreground">当前没有待办，已处理的需求会自动移出列表。</p>}
      <div className="divide-y overflow-hidden rounded-lg border bg-card shadow-sm empty:hidden">
        {data?.map(item => (
          <Link key={item.stage + item.id} to={'/demands/' + item.id}
            className="flex items-center gap-3 p-4 hover:bg-muted">
            <span className="shrink-0 rounded bg-primary/10 px-2 py-1 text-xs text-primary">{item.stage}</span>
            <div className="min-w-0 flex-1">
              <p className="[overflow-wrap:anywhere] font-medium">{item.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{item.no}{item.launch && ' · 计划上线 ' + item.launch}</p>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
      </div>
    </section>
  );
}
