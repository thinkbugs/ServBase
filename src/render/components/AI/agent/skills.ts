export type AgentSkill = {
  id: string
  title: string
  when: string
  content: string
}

const skills: AgentSkill[] = [
  {
    id: 'agent-operating-model',
    title: '智能体工作准则：证据、最小修改、正锚验证',
    when: '任何多步任务开始前',
    content: `# 工作准则
1. 先定义“完成”的可验证标准：HTTP 状态与页面内容、测试通过、数据库查询结果、进程/端口存活、日志无错误。不能只用“没有报错”当成功。
2. 先读后写：用 get_environment / audit_site / audit_project / read_logs / project_status 取证，禁止猜路径、端口、版本。
3. 计划分层：区分必需依赖、独立项、补充项；写明每个失败会阻断什么。补充动作失败只报告自身，不得回滚已完成的主操作。
4. 最小修改：优先 apply_patch 精确替换，禁止整文件重写；一次只改一个可验证变量；改动后重读关键片段。
5. 写操作必须走确认卡；一次确认只覆盖展示的操作。不要因为“上次同意过”而跳过确认。
6. 正锚验证：修改后必须重新测量目标行为，而不是看缓存/旧日志。端口、进程、接口、页面内容至少两项一致。
7. 失败边界：必需失败必须向上传递；跳过候选项要给出原因；保留已完成副作用，报告“完成/失败/跳过/未知”。
8. 数据诚实：不编造版本、路径、测试结果；不把 mock/示例数据当成真实数据；不静默删功能。发现原型占位数据要显式标注。
9. 报告格式：结论先行 → 证据（状态/输出/文件）→ 剩余风险与下一步。`
  },
  {
    id: 'site-full-chain',
    title: '站点访问全链路诊断（hosts → vhost → 代理 → 端口 → 进程 → HTTP）',
    when: '站点 403/404/500/502、打不开、打开错目录、反向代理异常',
    content: `# 全链路顺序
1. 站点配置：audit_site 读取 domain/root/type/reverseProxy/端口；确认 root 存在。
2. hosts：确认域名指向 127.0.0.1；缺失用 repair_site 重建。
3. vhost：读取 server/vhost/nginx/<hostId>.conf，确认 server_name、root、proxy_pass 与站点配置一致。
4. 目标端口：netstat 或 project_status 确认端口在监听；没有进程先启动项目。
5. 服务：Nginx/Apache/Caddy 运行；PHP 站点还要 PHP 运行。502 常见顺序：目标端口无进程 → 代理失败；Web 服务未启动 → 连接被拒。
6. HTTP：check_http 取状态码 + title；200 但没有正确内容时继续查 root/代理目标/缓存。
7. 日志：Nginx error log + 项目日志；错误时间要晚于最后一次操作。

# 开发态陷阱
- Nginx 反代 WebSocket 需要同时设置 Upgrade 与 Connection；只有 Upgrade 时 HMR 会失败（页面仍 200）。
- Next dev 的 allowedDevOrigins 未包含自定义域名时，/_next 资源会被拦截，表现为页面空白/样式丢失。
- 域名被系统代理接管时浏览器可能 502，而 curl 直连正常；区分“代理问题”和“服务问题”。`
  },
  {
    id: 'web-stack-local',
    title: '本地 Web 项目接入（Node/Next/Vite/PHP/Python/Go）',
    when: '把已有项目接入 ServBase，创建反代站点并跑起来',
    content: `# 流程
1. audit_project 扫描：框架、包管理器（lockfile）、dev/start 脚本、端口、必需服务、env 键名。
2. 服务缺口：按 scan 结果启动 Nginx + 运行时/数据库；已安装的版本不要重复安装。
3. 项目启动：start_project(path, port)；等待端口就绪；失败读日志摘要。
4. 站点：非 PHP 项目用 create_site(kind=proxy, port)；根目录填项目目录。
5. 验证：check_http 返回 200 且 title/摘要匹配；再 audit_site 确认 vhost 与代理目标。
6. 数据库：按 .env 的键名判断引擎；本地库缺失时先 create_database 再 import_sql。

# 常见根因
- 端口写死/脚本不支持 PORT：以脚本实际端口为准，不要强行改站点端口。
- 大项目 dev 编译 OOM：提高 NODE_OPTIONS=--max-old-space-size=8192（本项目 scripts/dev.sh 同步提高）。
- 生产/开发混淆：确认运行 NODE_ENV、dev 脚本与 allowedDevOrigins。
- 反向代理站点被当成 PHP 类型保存会导致不生成代理配置；保持 type=php + reverseProxy（ServBase 现有约定）。`
  },
  {
    id: 'postgres-migration',
    title: '远程 PostgreSQL 表结构迁移到本地',
    when: '需要把远程/生产 schema 拉到本地开发',
    content: `# 原则
只迁移结构时使用 --schema-only；不要顺手导数据。默认只导 public，避免 Supabase 内部 schema 的扩展（pg_net 等）导致失败。

# 步骤
1. 启动本地 PostgreSQL，创建目标库（createdb；存在则跳过）。
2. 用本地 pg_dump 连接远程：
   pg_dump --schema-only --schema=public --no-owner --no-privileges -f schema.sql "<remote-url>"
3. 预处理：删除 "CREATE SCHEMA public;" 行（本地 public 已存在），保留其余。
4. psql -v ON_ERROR_STOP=1 -d <db> -f schema.sql。
5. 验证：统计 public 表数量、抽查关键表与外键；失败时保留日志并报告首个错误。
6. 切换开发连接：把 .env.local 的 DATABASE_URL 指向本地，远程地址保留注释；不要打印口令。

# 兼容性
- 远程版本高于本地客户端时先升级 pg_dump；远程 17 + 本地 19 可正常 dump。
- 扩展不可用时优先缩小 schema 范围，不要盲目创建未知扩展。
- 应用若原本依赖 Supabase SDK，需要一个仅在无 Supabase 环境时启用的 pg 适配层；生产路径保持不变。`
  },
  {
    id: 'api-security-audit',
    title: 'API 写入与数据暴露审计',
    when: '交付前、涉及后台/会员/内容写入接口',
    content: `# 检查项
1. 枚举所有 app/api 下的 POST/PUT/PATCH/DELETE 处理函数。
2. 每个写接口必须有会话校验（getAdminSession / getMemberSession / 等价 guard），且校验在读取 body 与写库之前。
3. 列表接口检查是否泄露 email/phone/address 等隐私字段；只给管理员或裁剪字段。
4. 检查默认口令/测试账号；本地种子账号必须显式标注“仅本地”。
5. 检查对象级权限（IDOR）：能否用他人 id 读取/修改资源。
6. 匿名探测：无 Cookie 请求写接口应返回 401；带管理员 Cookie 应成功。两条都要测。

# 修复模式
- 统一在路由入口加 guard，不要在多个分支各写一份。
- 公开表单（联系、订阅、报名）保持公开，但要做字段校验与频率限制评估。
- 修复后跑“匿名 401 + 授权 200”双锚验证，并记录受保护路由数量。`
  },
  {
    id: 'browser-qa',
    title: '全站浏览器与接口巡检',
    when: '交付前测试所有页面',
    content: `# 路线
1. 建立路由清单：静态 page.tsx + 动态段；从首页抓取栏目/详情链接，去重。
2. HTTP 扫描：先 curl/批量请求拿状态码与 title，快速发现 500/404；并发不要过高，失败重试一次以排除 dev 编译抖动。
3. 浏览器巡检：逐页 goto，采集 console error、pageerror、requestfailed、破图、横向溢出、关键内容锚点。
4. 动态页要有数据样本：先造最小 fixture，再测详情页；测完标注测试数据。
5. 交互：登录/退出、表单提交（成功+失败）、收藏/关注、筛选、搜索、分页、移动端 390×844。
6. 正锚：页面必须出现预期文本/编号/状态，不能只看 200。
7. 输出矩阵：路由、状态、错误、溢出、锚点；失败项给根因与修复后复测结果。

# 常见陷阱
- 服务端 200 不代表客户端可用：还要看 /_next 资源与控制台。
- 富文本/iframe 外链（地图、统计）可能被拦截或弹广告，优先改成自有数据视图。
- 静态列表链接到动态路由时，详情页要有静态兜底，否则 404。
- 移动端负 overflow 是滚动条宽度，不是溢出；只有正值才是问题。`
  },
  {
    id: 'code-change-safety',
    title: '代码修改安全与验证',
    when: '需要修改项目源码',
    content: `# 规则
1. 读完整相关片段再改；不要凭记忆重写整个文件。
2. 使用 apply_patch 精确替换：oldText 必须唯一；多处替换显式 replaceAll。
3. 一次改一个主题；避免同时改数据层、UI、路由导致无法归因。
4. 改完立即验证：tsc/类型检查、lint（至少改动文件）、构建或启动、目标页面/接口。
5. HMR 会重置表单状态：测试交互前等编译完成或整页刷新；不要在 HMR 抖动时判定表单失败。
6. 共享状态/全局 Map 命名冲突（如 lucide 图标 Map 覆盖全局 Map）要用构造器前先确认作用域。
7. 禁止用空实现、假数据、假成功提示掩盖失败；失败要抛错并保留可诊断信息。
8. 修改后端写接口时同步验证前端调用仍带 Cookie/凭证。`
  },
  {
    id: 'windows-toolchain',
    title: 'Windows 工具链与编码陷阱',
    when: 'Windows 上执行命令、写脚本、传中文参数',
    content: `# 已验证的坑
- curl 在 Windows 发送中文时可能按 GBK 编码：用 UTF-8 文件 + --data-binary，不要用 -d 直接拼中文。
- PowerShell -File 读取无 BOM 的 UTF-8 可能乱码；脚本尽量 ASCII，或写 UTF-8 BOM。
- 非 ASCII 路径（如 C:\\Users\\中文）在 bash/grep 管道中要 LC_ALL=C 或直接用绝对路径；Node 写 /tmp 与 Git Bash 的 /tmp 可能不是同一目录。
- taskkill 的 /PID 会被 Git Bash 当路径：使用 MSYS_NO_PATHCONV=1 或 cmd //c。
- 端口占用用 netstat -ano 找 PID，再 taskkill /PID <pid> /T /F；先优雅关闭，避免残留 hosts。
- Node 大项目 dev 内存：--max-old-space-size=8192；OOM 会表现为连接被拒/进程消失。
- 浏览器自动化遇到 UAC/锁屏会失败；先确认前台会话可用。`
  }
]

export const SKILLS = skills

export const skillIndexText = (ids?: string[]) => {
  const list = ids ? skills.filter((item) => ids.includes(item.id)) : skills
  return list.map((item) => `- ${item.id}：${item.title}（${item.when}）`).join('\n')
}

export const getSkill = (name: string) =>
  skills.find((item) => item.id === name.trim()) ?? null
