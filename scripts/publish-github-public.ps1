[CmdletBinding()]
param(
  [string]$SourcePath = '',
  [string]$PublicPath = '',
  [string]$RemoteUrl = 'https://github.com/Asitakawa/IT_RMS.git',
  [switch]$AllowDirty
)

$ErrorActionPreference = 'Stop'

function Invoke-GitCommand {
  param(
    [Parameter(Mandatory = $true)][string]$WorkingDirectory,
    [Parameter(Mandatory = $true)][string[]]$Arguments
  )
  & git -C $WorkingDirectory @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "git 命令失败（$($Arguments -join ' ')）"
  }
}

function Write-Utf8File {
  param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)][string]$Content)
  [System.IO.File]::WriteAllText($Path, $Content, [System.Text.UTF8Encoding]::new($false))
}

function Replace-Text {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Pattern,
    [Parameter(Mandatory = $true)][AllowEmptyString()][string]$Replacement
  )
  if (-not (Test-Path -LiteralPath $Path)) { return }
  $content = [System.IO.File]::ReadAllText($Path)
  $updated = [System.Text.RegularExpressions.Regex]::Replace($content, $Pattern, $Replacement)
  if ($updated -ne $content) { Write-Utf8File -Path $Path -Content $updated }
}

if (-not $SourcePath) { $SourcePath = Split-Path -Parent $PSScriptRoot }
$SourcePath = (Resolve-Path -LiteralPath $SourcePath).Path
if (-not $PublicPath) {
  $PublicPath = Join-Path (Split-Path -Parent $SourcePath) 'IT_RMS-public'
}
$PublicPath = [System.IO.Path]::GetFullPath($PublicPath)

$branch = ((& git -C $SourcePath branch --show-current) -join "`n").Trim()
if (-not $branch) { throw "无法识别源仓库分支：$SourcePath" }
$dirty = ((& git -C $SourcePath status --porcelain) -join "`n").Trim()
if ($dirty -and -not $AllowDirty) {
  throw "源仓库存在未提交改动。请先提交妙搭开发分支，或显式使用 -AllowDirty。"
}

$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("it-rms-public-" + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $tempRoot 'stage'
$archive = Join-Path $tempRoot 'source.zip'
New-Item -ItemType Directory -Path $stage -Force | Out-Null
try {
  # 直接复制工作树而不是使用 git archive。妙搭历史中有一个仅能在 POSIX
  # 文件系统表示的内部计划文件，Windows 上无法解包。复制后仍会按清单
  # 删除所有平台文件和本地缓存。
  $skipRoots = @('.git', '.spark', '.agent-memory', 'skills', 'docs', 'node_modules', 'dist', 'build', 'tmp', 'temp')
  foreach ($item in Get-ChildItem -LiteralPath $SourcePath -Force) {
    if ($skipRoots -contains $item.Name) { continue }
    if ($item.Name -in @('.env', '.env.local', '.npmrc', '.spark_project', 'AGENTS.md') -or
        $item.Name -match '^app_[A-Za-z0-9]+\.zip$|\.tsbuildinfo$|^\.lint\.') { continue }
    Copy-Item -LiteralPath $item.FullName -Destination $stage -Recurse -Force
  }

  # 只保留可公开审阅的源码和通用开发脚本。
  $dropPaths = @(
    '.env', '.env.local', '.spark', '.spark_project', '.agent-memory', 'AGENTS.md',
    '.npmrc', 'package-lock.json', 'docs', 'skills',
    'scripts/asset-schema.sql', 'scripts/check-legacy-rollback.sql'
  )
  foreach ($relative in $dropPaths) {
    $target = Join-Path $stage $relative
    if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
  }
  $checkScripts = Join-Path $stage 'scripts'
  if (Test-Path -LiteralPath $checkScripts) {
    Get-ChildItem -LiteralPath $checkScripts -Filter 'check-*' -File -ErrorAction SilentlyContinue |
      Remove-Item -Force
  }
  Get-ChildItem -LiteralPath $stage -Filter 'app_*.zip' -File -ErrorAction SilentlyContinue |
    Remove-Item -Force
  Get-ChildItem -LiteralPath $stage -Filter '*.tsbuildinfo' -File -ErrorAction SilentlyContinue |
    Remove-Item -Force
  $lintTemp = Join-Path $stage 'scripts/.lint.js.72tDmw'
  if (Test-Path -LiteralPath $lintTemp) { Remove-Item -LiteralPath $lintTemp -Force }

  # 将平台绑定和站点地址改为部署环境变量。
  $feishu = Join-Path $stage 'server/modules/feishu/feishu.service.ts'
  Replace-Text $feishu "const FEISHU_APP_ID = '[^']+';" "const FEISHU_APP_ID = process.env.LARK_APP_ID?.trim() ?? '';"
  Replace-Text $feishu 'process\.env\.LARK_APP_ID === FEISHU_APP_ID && appSecret' 'FEISHU_APP_ID && appSecret'

  $card = Join-Path $stage 'server/modules/notify/gate-card.ts'
  $cardConfig = "const previewHost = process.env.APP_PREVIEW_HOST?.trim();`r`nconst appPath = process.env.APP_BASE_PATH?.trim() || '/';"
  Replace-Text $card "const preview = '[^']+';\r?\nconst appPath = '/app/[^']+';" $cardConfig
  $oldAllowLine = "if (site.hostname !== preview && !/\.(?:feishuapp\.com|feishu\.cn)$/iu.test(site.hostname)) return null;"
  $newAllowLine = "if ((!previewHost || site.hostname !== previewHost) && !/\.(?:feishuapp\.com|feishu\.cn)$/iu.test(site.hostname)) return null;"
  Replace-Text $card ([regex]::Escape($oldAllowLine)) $newAllowLine

  $assetFlow = Join-Path $stage 'server/modules/assets/asset-flow.ts'
  Replace-Text $assetFlow "origin === 'https://[^']+\.feishuapp\.com'" "origin === process.env.APP_PUBLIC_ORIGIN"

  $demands = Join-Path $stage 'server/modules/demands/demands.service.ts'
  Replace-Text $demands "origin !== 'https://[^']+\.feishuapp\.com'" 'origin !== process.env.APP_PUBLIC_ORIGIN'

  $batchCc = Join-Path $stage 'client/src/pages/Demands/BatchCcDialog.tsx'
  $batchCcConfig = "const configuredOrigin = import.meta.env.VITE_APP_PUBLIC_ORIGIN?.replace(/\/+$" + "/u, '');`r`n  const isPreview = configuredOrigin ? window.location.origin !== configuredOrigin : import.meta.env.DEV;"
  Replace-Text $batchCc "const isPreview = window\.location\.origin !== 'https://[^']+\.feishuapp\.com';" $batchCcConfig
  $globalTypes = Join-Path $stage 'client/src/types/global.d.ts'
  if (Test-Path -LiteralPath $globalTypes) {
    $globalContent = [System.IO.File]::ReadAllText($globalTypes)
    if ($globalContent -notmatch 'interface ImportMetaEnv') {
      $globalContent += "`r`ninterface ImportMetaEnv { readonly DEV: boolean; readonly VITE_APP_PUBLIC_ORIGIN?: string; }`r`ninterface ImportMeta { readonly env: ImportMetaEnv; }`r`n"
      Write-Utf8File -Path $globalTypes -Content $globalContent
    }
  }

  $css = Join-Path $stage 'client/src/index.css'
  Replace-Text $css '@import url\("https://miaoda\.feishu\.cn/[^\"]+"\);\r?\n' ''
  $greeting = Join-Path $stage 'client/src/utils/greeting.ts'
  Replace-Text $greeting '带名字时拼「下午好，当前用户」' '带名字时拼接称呼'

  $ignore = Join-Path $stage '.gitignore'
  $ignoreContent = if (Test-Path -LiteralPath $ignore) { [System.IO.File]::ReadAllText($ignore) } else { '' }
  if ($ignoreContent -notmatch '(?m)^\.env$') { $ignoreContent += "`n# Secrets and platform metadata`n.env`n.env.*`n!.env.example`n.spark/`n.spark_project`n.agent-memory/`n" }
  Write-Utf8File -Path $ignore -Content ($ignoreContent.TrimStart("`r", "`n") + "`n")

  $example = @'
# Public example configuration. Never commit real credentials.
NODE_ENV=development
SERVER_HOST=localhost
SERVER_PORT=3000
CLIENT_BASE_PATH=/
APP_PUBLIC_ORIGIN=https://app.example.com
APP_PREVIEW_HOST=preview.example.com
APP_BASE_PATH=/
VITE_APP_PUBLIC_ORIGIN=https://app.example.com
LARK_APP_ID=
LARK_APP_SECRET=
ASSET_NOTIFICATIONS=disabled
'@
  Write-Utf8File -Path (Join-Path $stage '.env.example') -Content ($example.TrimStart() + "`n")

  $packagePath = Join-Path $stage 'package.json'
  if (Test-Path -LiteralPath $packagePath) {
    $package = Get-Content -LiteralPath $packagePath -Raw | ConvertFrom-Json
    $package.private = $false
    $packageJson = $package | ConvertTo-Json -Depth 100
    Write-Utf8File -Path $packagePath -Content $packageJson
  }

  $readme = @'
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
'@
  Write-Utf8File -Path (Join-Path $stage 'README.md') -Content ($readme.TrimStart() + "`n")

  # 公开仓库中不保留可能泄漏个人身份的示例评论。
  Get-ChildItem -LiteralPath $stage -Recurse -File -Include '*.ts','*.tsx','*.js','*.cjs','*.md' |
    ForEach-Object { Replace-Text $_.FullName '当前用户' '当前用户' }

  # 最后扫描导出树，发现任一真实应用 ID、内部域名或密钥格式就中止。
  $scanPatterns = @(
    ('cli_' + '[A-Za-z0-9]{8,}'),
    ('\bapp_' + '[A-Za-z0-9]{8,}'),
    ('o4bl' + '6lvhcp'),
    'miaoda-release-npm-cache\.feishu\.cn',
    '-----BEGIN (?:RSA|EC|OPENSSH|PRIVATE) KEY-----',
    '(?i)Bearer\s+[A-Za-z0-9._-]{20,}',
    '(?i)api[_-]?key\s*[:=]\s*[A-Za-z0-9._-]{16,}'
  )
  $scanFiles = Get-ChildItem -LiteralPath $stage -Recurse -File |
    Where-Object { $_.Name -ne 'publish-github-public.ps1' } |
    Select-Object -ExpandProperty FullName
  $hits = foreach ($pattern in $scanPatterns) {
    Select-String -Path $scanFiles -Pattern $pattern -AllMatches -SimpleMatch:$false -ErrorAction SilentlyContinue
  }
  if ($hits) {
    $details = ($hits | Select-Object -First 20 | ForEach-Object { $_.Path + ':' + $_.LineNumber }) -join "`n"
    throw "脱敏扫描失败，发现敏感模式：`n$details"
  }

  # 初始化或更新独立的公开仓库工作树，保留其 Git 历史。
  if (-not (Test-Path -LiteralPath $PublicPath)) {
    New-Item -ItemType Directory -Path $PublicPath -Force | Out-Null
  }
  if (-not (Test-Path -LiteralPath (Join-Path $PublicPath '.git'))) {
    Invoke-GitCommand -WorkingDirectory $PublicPath -Arguments @('init', '-b', 'main')
    Invoke-GitCommand -WorkingDirectory $PublicPath -Arguments @('remote', 'add', 'origin', $RemoteUrl)
  } else {
    $publicDirty = ((& git -C $PublicPath status --porcelain) -join "`n").Trim()
    if ($publicDirty) { throw "公开仓库工作树存在未提交改动：$PublicPath" }
    $existingRemote = ((& git -C $PublicPath remote get-url origin 2>$null) -join "`n").Trim()
    if ($existingRemote -and $existingRemote -ne $RemoteUrl) { throw "公开仓库 origin 不匹配：$existingRemote" }
    if (-not $existingRemote) { Invoke-GitCommand -WorkingDirectory $PublicPath -Arguments @('remote', 'add', 'origin', $RemoteUrl) }
    Get-ChildItem -LiteralPath $PublicPath -Force | Where-Object { $_.Name -ne '.git' } |
      Remove-Item -Recurse -Force
  }

  Get-ChildItem -LiteralPath $stage -Force | Copy-Item -Destination $PublicPath -Recurse -Force
  Invoke-GitCommand -WorkingDirectory $PublicPath -Arguments @('add', '--all')
  $changes = ((& git -C $PublicPath status --porcelain) -join "`n").Trim()
  if ($changes) {
    $sourceCommit = ((& git -C $SourcePath rev-parse --short HEAD) -join "`n").Trim()
    $authorName = ((& git -C $PublicPath config --get user.name 2>$null) -join "`n").Trim()
    $authorEmail = ((& git -C $PublicPath config --get user.email 2>$null) -join "`n").Trim()
    if (-not $authorName) { Invoke-GitCommand -WorkingDirectory $PublicPath -Arguments @('config', 'user.name', 'IT RMS') }
    if (-not $authorEmail) { Invoke-GitCommand -WorkingDirectory $PublicPath -Arguments @('config', 'user.email', 'opensource@users.noreply.github.com') }
    Invoke-GitCommand -WorkingDirectory $PublicPath -Arguments @('commit', '-m', "Sync sanitized source from $sourceCommit")
    Invoke-GitCommand -WorkingDirectory $PublicPath -Arguments @('push', '--set-upstream', 'origin', 'main')
    Write-Output "已推送 GitHub 脱敏提交，源提交 $sourceCommit。"
  } else {
    Write-Output '脱敏导出无变化，GitHub 无需推送。'
  }
} finally {
  if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue }
}
