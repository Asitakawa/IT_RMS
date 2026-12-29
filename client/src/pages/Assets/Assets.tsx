import { useState } from 'react';
import { Link, Route, Routes, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, ChevronRight, Plus, Search, Settings2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { assetApi } from '@/api/assets';
import { assetNo, ASSET_STATUS, yuan, type AssetStatus, type AssetScope } from '@shared/assets';
import { dateText, fieldStyle, Loading, Mode, PageTitle, People, Status } from './common';
import AssetSettings from './Settings';
import AssetFormPage from './Form';
import Detail from './Detail';

function Pool({ manage, base }: { manage: boolean; base: string }) {
  const [query, setQuery] = useSearchParams();
  const tabs: Partial<Record<AssetScope, string>> = manage
    ? { all: '全部申请', assign: '待指派', todo: '待我处理' }
    : { mine: '我发起的', todo: '待我处理', copied: '抄送我的', involved: '我参与的' };
  const scope = (Object.keys(tabs).find((key) => key === query.get('scope')) ??
    Object.keys(tabs)[0]) as AssetScope;
  const page = Math.max(1, Number.parseInt(query.get('page') ?? '1', 10) || 1);
  const keyword = query.get('keyword') ?? '';
  const [text, setText] = useState(keyword);
  const status = Object.keys(ASSET_STATUS).find((key) => key === query.get('status')) as
    | AssetStatus
    | undefined;
  function change(params: Record<string, string>) {
    const next = new URLSearchParams(query);
    next.delete('page');
    for (const [key, value] of Object.entries(params)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setQuery(next);
  }
  const result = useQuery({
    queryKey: ['assets', 'list', scope, page, keyword, status],
    queryFn: () => assetApi.list(scope, page, keyword, status),
  });
  const data = result.data;
  return (
    <>
      <PageTitle title={manage ? '资产申请池' : '资产申请'}>
        {manage && (
          <Button variant="outline" asChild>
            <Link to={base + '/settings'}>
              <Settings2 />
              流程设置
            </Link>
          </Button>
        )}
        <Button asChild>
          <Link to={base + '/new'}>
            <Plus />
            新建资产申请
          </Link>
        </Button>
      </PageTitle>
      <Card className="@container/requests min-w-0 overflow-hidden hover:translate-y-0">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-4 md:p-5">
          <div className="flex flex-wrap gap-1">
            {Object.entries(tabs).map(([key, name]) => (
              <Button
                size="sm"
                key={key}
                variant={key === scope ? 'default' : 'ghost'}
                onClick={() => change({ scope: key, status: '' })}
              >
                {name}
              </Button>
            ))}
          </div>
          <form
            className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 @lg/requests:flex @lg/requests:w-auto @lg/requests:flex-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              change({ keyword: text.trim() });
            }}
          >
            {scope !== 'assign' && (
              <select
                aria-label="申请状态"
                className={fieldStyle + ' col-span-full @lg/requests:w-auto'}
                value={status ?? ''}
                onChange={(e) => change({ status: e.target.value })}
              >
                <option value="">全部状态</option>
                {Object.entries(ASSET_STATUS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            )}
            <Input
              className="min-w-0 flex-1 @lg/requests:min-w-52"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={80}
              placeholder="单号、设备、型号或部门"
            />
            <Button variant="outline" aria-label="搜索">
              <Search />
            </Button>
          </form>
        </div>
        {!data ? (
          <Loading error={result.error} retry={() => void result.refetch()} />
        ) : (
          <>
            {!data.items.length && (
              <div className="flex flex-col items-center gap-3 px-4 py-16 text-sm text-muted-foreground">
                <Boxes className="size-9 text-violet" />
                <p>
                  {keyword || status
                    ? '没有匹配的申请'
                    : scope === 'todo'
                      ? '目前没有需要你处理的申请'
                      : '暂无资产申请记录'}
                </p>
                {scope === 'mine' && !keyword && !status && (
                  <Button asChild variant="outline">
                    <Link to={base + '/new'}>发起第一张申请</Link>
                  </Button>
                )}
              </div>
            )}
            {data.items.map((item) => (
              <Link
                to={base + '/' + item.id + '?' + query.toString()}
                key={item.id}
                className="grid min-w-0 grid-cols-2 items-center gap-3 border-b border-border p-4 text-sm transition-colors hover:bg-muted @3xl/requests:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.15fr)_auto] @3xl/requests:p-5"
              >
                <div className="col-span-2 min-w-0 space-y-1 @3xl/requests:col-span-1">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{item.title}</span>
                    {item.urgent && <span className="shrink-0 text-xs text-destructive">紧急</span>}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {assetNo(item.id)} · {item.department}
                  </p>
                  <People ids={[item.applicant]} />
                </div>
                <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                  <p className="text-xs text-muted-foreground">{item.buy ? '采购预算' : '库存领用'}</p>
                  <div className="tnum font-medium [overflow-wrap:anywhere]">
                    {item.buy ? yuan(item.total) : item.count + ' 件'}
                  </div>
                </div>
                <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                  <Status status={item.status} />
                  <p className="text-xs text-muted-foreground">
                    {item.handler || item.status === 'assign' ? item.stage : ''}
                  </p>
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-xs text-muted-foreground">{dateText(item.updatedAt)}</p>
                  {item.handler && <People ids={[item.handler]} />}
                </div>
                <ChevronRight className="size-4 justify-self-end text-muted-foreground" />
              </Link>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
              <Mode live={data.live} />
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">共 {data.total} 单</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => change({ page: String(page - 1) })}
                >
                  上一页
                </Button>
                <span className="tnum">{page}</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page * 20 >= data.total}
                  onClick={() => change({ page: String(page + 1) })}
                >
                  下一页
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </>
  );
}

export default function Assets({ manage = false }: { manage?: boolean }) {
  const base = manage ? '/manage/assets' : '/assets';
  return (
    <main className="rise mx-auto w-full max-w-[1360px] space-y-6 px-4 py-7 md:px-6 md:py-10">
      <Routes>
        <Route index element={<Pool manage={manage} base={base} />} />
        <Route path="new" element={<AssetFormPage base={base} />} />
        {manage && <Route path="settings" element={<AssetSettings base={base} />} />}
        <Route path=":id" element={<Detail base={base} />} />
      </Routes>
    </main>
  );
}
