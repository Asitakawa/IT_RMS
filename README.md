# IT RMS

IT 需求管理系统，提供需求提交、审批、评估、执行、验收和通知能力。

## 公开版本说明

该仓库是从托管平台开发分支导出的脱敏源码。飞书应用凭证、应用 ID、平台项目元数据、内部开发记忆、业务测试报告和内部依赖地址均未提交。部署时请通过环境变量注入配置，不要把真实凭证写入仓库。

## 本地开发

1. 安装 Node.js 22+ 和 npm 10+。
2. 复制 `.env.example` 为 `.env`，填写部署环境所需变量。
3. 执行 `npm install`，再执行 `npm run type:check` 或 `npm run build`。
4. 需要飞书通知时配置 `LARK_APP_ID` 与 `LARK_APP_SECRET`。未配置时通知客户端保持关闭。

部分 `@lark-apaas/*` 依赖由托管运行环境提供，公开仓库只包含源码，不包含平台凭证或平台元数据。

## 从托管开发分支同步

在源仓库提交开发分支后，从该仓库运行：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/publish-github-public.ps1
```

脚本会从当前提交生成无历史关联的脱敏工作树，删除平台文件，替换部署地址和应用绑定，执行敏感信息扫描，然后提交并推送到 GitHub `main`。源仓库的 `origin` 远端和历史不会被改写。

## 安全

发现凭证、个人标识或内部数据误提交时，请立即撤销凭证并联系仓库维护者。请通过 GitHub 私密渠道报告安全问题，不要在公开 issue 中粘贴敏感内容。
