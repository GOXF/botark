import { useState, type ReactNode } from 'react'
import { Check, Copy, Download, ExternalLink, Globe, KeyRound, Plug, RotateCw, Zap } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { Field, TextInput as BaseInput } from '@/components/ui/Field'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { StatusBadge } from '@/components/ui/Status'

/**
 * m122w（PR #122 二期效果图）：「对外发布 · 公网地址」设置向导。真组件 + 假数据，只在 mock 里，App 不引用。
 * 四张：w1 选方式（ngrok 未配置）、w2 ngrok 已连通、w3 自定义地址（测试失败）、w4 发布入口 + 注册到客户端。
 */

/** 深色下 sunken 与卡片 surface 同色（#262626），卡片里的输入框改用 main 底才看得见。 */
function TextInput({ className, ...props }: React.ComponentProps<typeof BaseInput>) {
  return <BaseInput className={`dark:bg-main ${className ?? ''}`} {...props} />
}

type Mode = 'temporary' | 'ngrok' | 'custom'

const MODE_OPTIONS = [
  { value: 'temporary' as const, label: '临时' },
  { value: 'ngrok' as const, label: '固定 · ngrok' },
  { value: 'custom' as const, label: '自定义' }
]

const MODE_DESC: Record<Mode, string> = {
  temporary: '什么都不用配。每次开启地址都会变，ChatGPT / Dot 里要重新添加。',
  ngrok: '免费注册 ngrok，粘一次 authtoken，得到一个永久不变的地址。推荐。',
  custom: '用你自己的域名或服务器转发（frp、Caddy、Cloudflare 命名隧道等）。'
}

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-[780px] flex-col gap-5 bg-main p-6">
      <div>
        <div className="flex items-center gap-2.5">
          <h2 className="text-[17px] font-semibold tracking-tight text-ink">对外发布</h2>
          <span className="inline-flex h-5 items-center rounded-full bg-accent-50 px-2 text-[11px] font-medium text-accent-700 dark:text-accent-400">新</span>
        </div>
        <p className="mt-1 text-[13px] text-ink-secondary">
          让 ChatGPT、Dot、Claude、Hark 等从外网连到这台电脑上的 BotArk。三个入口共用一个公网地址。
        </p>
      </div>
      {children}
    </div>
  )
}

function Card({ title, desc, right, children }: { title: string; desc?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line/70 bg-surface p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-medium text-ink">{title}</h3>
          {desc && <p className="mt-0.5 text-[12px] text-ink-secondary">{desc}</p>}
        </div>
        {right}
      </div>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  )
}

function Step({ n, done, title, children }: { n: number; done?: boolean; title: string; children?: ReactNode }) {
  return (
    <div className="flex gap-3">
      <div
        className={
          done
            ? 'flex size-6 shrink-0 items-center justify-center rounded-full bg-status-online/10 text-status-online-ink'
            : 'flex size-6 shrink-0 items-center justify-center rounded-full bg-sunken text-[12px] font-medium text-ink-secondary'
        }
      >
        {done ? <Check className="size-3.5" /> : n}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <div className="text-[13px] font-medium text-ink">{title}</div>
        {children}
      </div>
    </div>
  )
}

function CopyRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <TextInput readOnly value={value} className="font-mono text-[13px]" />
        <Button size="md" variant="secondary"><Copy />复制</Button>
      </div>
    </Field>
  )
}

function ModePicker({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <SegmentedControl value={mode} onValueChange={setMode} options={MODE_OPTIONS} size="md" aria-label="公网地址方式" />
      <p className="text-[12px] text-ink-muted">{MODE_DESC[mode]}</p>
    </div>
  )
}

function Notice({ tone, children }: { tone: 'error' | 'ok'; children: ReactNode }) {
  return tone === 'error' ? (
    <div role="alert" className="rounded-xl border border-status-error/30 bg-status-error/10 px-3.5 py-2.5 text-[13px] text-status-error-ink">{children}</div>
  ) : (
    <div className="flex items-center gap-2 rounded-xl border border-status-online/30 bg-status-online/10 px-3.5 py-2.5 text-[13px] text-status-online-ink">
      <Check className="size-4" />{children}
    </div>
  )
}

/** w1：选方式，ngrok 还没配好。 */
export function M122wModeMock() {
  const [mode, setMode] = useState<Mode>('ngrok')
  return (
    <Page>
      <Card title="公网地址" desc="选一种方式。改了之后，已开启的入口会停下，重新开启即生效。" right={<StatusBadge status="offline" label="未配置" />}>
        <ModePicker mode={mode} setMode={setMode} />
        <div className="flex flex-col gap-4 rounded-xl bg-main p-4">
          <Step n={1} done title="找到 ngrok 程序">
            <p className="text-[12px] text-ink-muted">已找到：C:\Users\goxf\AppData\Roaming\BotArk\bin\ngrok.exe（v3.19）</p>
          </Step>
          <Step n={2} title="注册 ngrok 免费账号">
            <div className="flex gap-2">
              <Button size="sm" variant="secondary"><ExternalLink />打开注册页</Button>
              <span className="self-center text-[12px] text-ink-muted">用 Google / GitHub 一键注册即可</span>
            </div>
          </Step>
          <Step n={3} title="复制 authtoken 粘到这里">
            <div className="flex gap-2">
              <TextInput type="password" placeholder="2abc…（从 ngrok 后台 Your Authtoken 复制）" />
              <Button size="md" variant="secondary"><ExternalLink />打开 authtoken 页</Button>
            </div>
            <p className="text-[12px] text-ink-muted">用系统钥匙串加密保存，不会明文写入磁盘。</p>
          </Step>
          <Step n={4} title="测试连通">
            <div>
              <Button size="md" variant="primary" disabled><Zap />保存并测试</Button>
            </div>
          </Step>
        </div>
        <p className="text-[12px] text-ink-muted">没装 ngrok？<button className="text-accent-700 dark:text-accent-400">自动下载</button>（约 10 MB，校验 sha256 后放进 BotArk 数据目录）</p>
      </Card>
    </Page>
  )
}

/** w2：ngrok 已连通，地址固定。 */
export function M122wNgrokOkMock() {
  const [mode, setMode] = useState<Mode>('ngrok')
  return (
    <Page>
      <Card title="公网地址" desc="选一种方式。改了之后，已开启的入口会停下，重新开启即生效。" right={<StatusBadge status="online" label="已连通" />}>
        <ModePicker mode={mode} setMode={setMode} />
        <Notice tone="ok">测试通过：从公网回到这台电脑用了 320 ms。</Notice>
        <CopyRow label="你的固定地址" value="https://glad-otter-quietly.ngrok-free.dev" hint="账号自带的开发域名，永久不变。ngrok 免费版不能改名。" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="authtoken" hint="已加密保存">
            <div className="flex gap-2">
              <TextInput readOnly value="••••••••••••••••" />
              <Button size="md" variant="ghost">更换</Button>
            </div>
          </Field>
          <Field label="指定域名（可选）" hint="不填用账号默认开发域名">
            <TextInput placeholder="xxx.ngrok-free.dev" />
          </Field>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-main px-4 py-3">
          <div>
            <div className="text-[13px] font-medium text-ink">本月用量</div>
            <div className="text-[12px] text-ink-muted">请求 1,284 / 20,000 · 流量 46 MB / 1 GB（本机计数，快到上限会提醒）</div>
          </div>
          <Button size="sm" variant="secondary"><RotateCw />重新测试</Button>
        </div>
      </Card>
    </Page>
  )
}

const SNIPPETS = {
  caddy: 'mcp.example.com {\n  reverse_proxy 127.0.0.1:18080\n}',
  nginx: 'location / {\n  proxy_pass http://127.0.0.1:18080;\n  proxy_set_header Host $host;\n  proxy_buffering off;\n}',
  frpc: '[[proxies]]\nname = "botark"\ntype = "http"\nlocalIP = "127.0.0.1"\nlocalPort = 18080\ncustomDomains = ["mcp.example.com"]'
}

/** w3：自定义地址，测试失败示例。 */
export function M122wCustomMock() {
  const [mode, setMode] = useState<Mode>('custom')
  const [snip, setSnip] = useState<keyof typeof SNIPPETS>('frpc')
  return (
    <Page>
      <Card title="公网地址" desc="选一种方式。改了之后，已开启的入口会停下，重新开启即生效。" right={<StatusBadge status="error" label="连不通" />}>
        <ModePicker mode={mode} setMode={setMode} />
        <Field label="公网基地址" hint="BotArk 会在后面拼 /mcp/… 等路径">
          <TextInput defaultValue="https://mcp.example.com" />
        </Field>
        <div className="grid grid-cols-[1fr_160px] gap-3">
          <Field label="启动命令（可选）" hint="随入口开关一起启动和停止；不填就由你自己保证转发">
            <TextInput defaultValue='frpc -c "D:/tools/frpc.toml"' className="font-mono text-[13px]" />
          </Field>
          <Field label="本地端口" hint="留空随机">
            <TextInput defaultValue="18080" />
          </Field>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-ink">把 https://mcp.example.com 转发到 127.0.0.1:18080</span>
            <SegmentedControl value={snip} onValueChange={setSnip} size="sm" options={[{ value: 'caddy', label: 'Caddy' }, { value: 'nginx', label: 'nginx' }, { value: 'frpc', label: 'frpc' }]} aria-label="配置示例" />
          </div>
          <pre className="rounded-lg bg-sunken dark:bg-main px-3.5 py-3 font-mono text-[12px] leading-5 text-ink-secondary">{SNIPPETS[snip]}</pre>
        </div>
        <Notice tone="error">公网地址返回 HTTP 502（检查转发是否指向本机 18080 端口）。</Notice>
        <div className="flex gap-2">
          <Button size="md" variant="primary"><Zap />保存并测试</Button>
          <Button size="md" variant="ghost">恢复默认中转（botark-m.haisiku.com）</Button>
        </div>
      </Card>
    </Page>
  )
}

function EntryRow({ icon, title, desc, on, path }: { icon: ReactNode; title: string; desc: string; on: boolean; path: string }) {
  const [v, setV] = useState(on)
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sunken text-ink-muted [&_svg]:size-4">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-medium text-ink">{title}</span>
          <span className="font-mono text-[11px] text-ink-muted">{path}</span>
        </div>
        <div className="text-[12px] text-ink-secondary">{desc}</div>
      </div>
      <SwitchPill checked={v} onCheckedChange={setV} aria-label={title} />
    </div>
  )
}

/** w4：选要发布的入口 + 注册到客户端。 */
export function M122wPublishMock() {
  const [client, setClient] = useState<'chatgpt' | 'header' | 'hark'>('chatgpt')
  return (
    <Page>
      <Card title="发布哪些入口" desc="默认全关；只开了的才能从外网访问，其他路径一律 404。" right={<StatusBadge status="online" label="ngrok 在线" />}>
        <div className="flex flex-col divide-y divide-line">
          <EntryRow icon={<Plug />} title="调度连接器" path="/mcp/…" desc="ChatGPT / Dot 把任务委派给勾选的 Grok Bot" on />
          <EntryRow icon={<KeyRound />} title="MCP 控制" path="/control/…" desc="Claude、Hark 等遥控 BotArk（原「手机同步 → MCP 控制」）" on={false} />
          <EntryRow icon={<Globe />} title="工作区门户" path="/portal/…" desc="给 Hark 等读写工作区文件的网页" on />
        </div>
        <p className="text-[12px] text-ink-muted">空闲 15 分钟自动关闭；地址固定，再开还是同一个。自加 MCP 服务对外发布在 MCP 设置里每个服务单独开。</p>
      </Card>

      <Card title="添加到客户端" desc="按客户端给好要填的内容，复制粘贴即可。">
        <SegmentedControl
          value={client}
          onValueChange={setClient}
          size="md"
          options={[{ value: 'chatgpt', label: 'ChatGPT / Dot' }, { value: 'header', label: 'Claude / Cursor / Codex' }, { value: 'hark', label: 'Hark' }]}
          aria-label="客户端"
        />
        {client === 'chatgpt' && (
          <>
            <CopyRow label="MCP 地址（含专属密钥，别外传）" value="https://glad-otter-quietly.ngrok-free.dev/mcp/q8Zf3hK1mN0pR7sT2vX9yB4cD6eG5jL8wA1uI3oP0" />
            <div className="rounded-xl bg-main px-4 py-3 text-[13px] text-ink-secondary">
              设置 → 应用与连接器 → 高级 → 开发者模式 → 创建，粘贴地址，<span className="font-medium text-ink">认证选「不认证」</span>。
            </div>
            <div className="flex gap-2">
              <Button size="md" variant="primary"><ExternalLink />在 ChatGPT 中打开</Button>
              <Button size="md" variant="secondary"><RotateCw />换钥匙（旧地址立即失效）</Button>
            </div>
          </>
        )}
      </Card>
      <p className="text-[12px] text-ink-muted">「在 ChatGPT 中打开」用对应账号分区打开连接器设置页，BotArk 不会替你点按钮。</p>
    </Page>
  )
}

/** w4b：同一张卡切到 Claude / Cursor / Codex。 */
export function M122wPublishHeaderMock() {
  return (
    <Page>
      <Card title="添加到客户端" desc="按客户端给好要填的内容，复制粘贴即可。">
        <SegmentedControl value="header" onValueChange={() => {}} size="md" options={[{ value: 'chatgpt', label: 'ChatGPT / Dot' }, { value: 'header', label: 'Claude / Cursor / Codex' }, { value: 'hark', label: 'Hark' }]} aria-label="客户端" />
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-ink">配置片段（mcp.json）</span>
            <Button size="sm" variant="secondary"><Copy />复制</Button>
          </div>
          <pre className="rounded-lg bg-sunken dark:bg-main px-3.5 py-3 font-mono text-[12px] leading-5 text-ink-secondary">{`{
  "mcpServers": {
    "botark": {
      "url": "https://glad-otter-quietly.ngrok-free.dev/mcp",
      "headers": { "Authorization": "Bearer ••••••••（复制时填入真实令牌）" }
    }
  }
}`}</pre>
        </div>
        <p className="text-[12px] text-ink-muted">能发请求头的客户端用 Bearer，地址不带密钥；也可以直接用带密钥的地址。</p>
        <div><Button size="md" variant="secondary"><Download />下载配置文件</Button></div>
      </Card>
    </Page>
  )
}
