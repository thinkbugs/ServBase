<template>
  <div ref="input" class="app-ai-tool">
    <el-autocomplete
      ref="el"
      v-model="content"
      :trigger-on-focus="true"
      :clearable="true"
      popper-class="app-ai-tool-suggest-popper"
      :fetch-suggestions="querySearch"
      resize="none"
    ></el-autocomplete>
    <el-button round :icon="ChatLineRound" @click.stop="submit"></el-button>
  </div>
</template>

<script lang="ts" setup>
  import { onMounted, ref, onBeforeUnmount, computed } from 'vue'
  import { ChatLineRound } from '@element-plus/icons-vue'
  import { AIStore } from '@/components/AI/store'
  import { CreateSiteTest } from '@/components/AI/Task/CreateSiteTest'
  import { AIKeys, AIKeysEN } from '@/components/AI/key'
  import { ServiceAIKeys } from '@/components/AI/serviceKeys'
  import { AISetup } from '@/components/AI/setup'
  import Router from '@/router'
  import { CreateSite } from '@/components/AI/Task/CreateSite'
  import { SiteAccessIssues } from '@/components/AI/Task/SiteAccessIssues'
  import { NginxStartFail } from '@/components/AI/Task/NginxStartFail'
  import { ApacheStartFail } from '@/components/AI/Task/ApacheStartFail'
  import { MysqlStartFail } from '@/components/AI/Task/MysqlStartFail'
  import { MariadbStartFail } from '@/components/AI/Task/MariadbStartFail'
  import { MemcachedStartFail } from '@/components/AI/Task/MemcachedStartFail'
  import { AppStore } from '@/store/app'
  import { BrewStore } from '@/store/brew'
  import { I18nT } from '@lang/index'
  import { wordSplit } from '@/components/AI/Fn/Util'
  import { BrewPHP7Issues } from '@/components/AI/Task/BrewPHP7Issues'
  import { VersionManagerEmpty } from '@/components/AI/Task/VersionManagerEmpty'
  import { VersionInstallSlow } from '@/components/AI/Task/VersionInstallSlow'
  import { MacportInstall } from '@/components/AI/Task/MacportInstall'
  import { HomebrewInstall } from '@/components/AI/Task/HomebrewInstall'
  import { MysqlPassword } from '@/components/AI/Task/MysqlPassword'
  import { extractProjectPath, scanProject } from '@/components/AI/projectScan'
  import { fs } from '@/util/NodeFn'

  interface RestaurantItem {
    value: string
  }
  const input = ref()
  const el = ref()
  const content = ref('')
  const aiStore = AIStore()
  const appStore = AppStore()
  const brewStore = BrewStore()

  const taskRunning = computed(() => {
    return (
      aiStore?.currentTask?.state === 'normal' ||
      aiStore?.currentTask?.state === 'running' ||
      aiStore?.currentTask?.state === 'waitInput'
    )
  })

  const FenciDict: { [k: string]: Array<string> } = {}

  const allKeys = () => [
    ...(appStore.config.setup.lang === 'zh' ? AIKeys() : AIKeysEN()),
    ...ServiceAIKeys(appStore.config.setup.lang)
  ]

  const querySearch = (queryString: string, cb: any) => {
    const ALLKeys = allKeys()
    const find = ALLKeys.find((a) => a.txt === queryString.trim())
    if (find) {
      cb([
        {
          value: find.txt
        }
      ])
      return
    }
    let results: Array<RestaurantItem> = []
    if (queryString) {
      const key = queryString.toLowerCase()
      const send = (arr: Array<string>) => {
        results = ALLKeys.filter((a) => {
          return a.tips.flat().some((s) => arr.some((k) => k.includes(s) || s.includes(k)))
        }).map((a) => {
          return {
            value: a.txt
          }
        })
        cb(results)
      }
      if (FenciDict[key]) {
        send(FenciDict[key])
        return
      }
      wordSplit(key).then((keys: Array<string>) => {
        FenciDict[key] = keys
        send(FenciDict[key])
      })
    } else {
      if (!taskRunning.value) {
        results = ALLKeys.map((a) => {
          return {
            value: a.txt
          }
        })
      } else {
        results = ALLKeys.filter((a) => a.task === 'StopTask').map((a) => {
          return {
            value: a.txt
          }
        })
      }
      cb(results)
    }
  }

  const checkContent = (v: string) => {
    const ALLKeys = allKeys()
    const find = ALLKeys.find((a) => a.txt === v)
    if (find?.task === 'StopTask' && aiStore?.currentTask) {
      aiStore.currentTask.state = 'failed'
      aiStore.currentTask = undefined
      aiStore.chatList.push({
        user: 'ai',
        content: I18nT('ai.tasksAborted')
      })
      return
    }
    if (aiStore?.currentTask?.state === 'normal' || aiStore?.currentTask?.state === 'running') {
      aiStore.chatList.push({
        user: 'ai',
        content: I18nT('ai.taskInProgress')
      })
      return
    }
    if (aiStore?.currentTask?.state === 'waitInput') {
      aiStore?.currentTask?.next(v)
      return
    }
    if (find && (find as any).task === 'OpenService') {
      const module = (find as any).module as string
      const label = (find as any).label as string
      const zh = appStore.config.setup.lang === 'zh'
      aiStore.chatList.push({
        user: 'ai',
        content: zh
          ? `正在打开「${label}」配置页，可进行版本安装、启停服务与参数配置。`
          : `Opening the ${label} configuration page: versions, service start/stop and settings.`
      })
      AISetup.aiShow = false
      aiStore.requestClose()
      Router.push({ path: `/${module}` }).then().catch()
      return
    }
    if (find) {
      switch (find.task) {
        case 'CreateSiteTest':
          aiStore.currentTask = new CreateSiteTest()
          aiStore.currentTask.next()
          break
        case 'CreateSite':
          aiStore.currentTask = new CreateSite()
          aiStore.currentTask.next()
          break
        case 'SiteAccessIssues':
          aiStore.currentTask = new SiteAccessIssues()
          aiStore.currentTask.next()
          break
        case 'StartNginx':
          aiStore.currentTask = new NginxStartFail()
          aiStore.currentTask.next()
          break
        case 'StartApache':
          aiStore.currentTask = new ApacheStartFail()
          aiStore.currentTask.next()
          break
        case 'StartMysql':
          aiStore.currentTask = new MysqlStartFail()
          aiStore.currentTask.next()
          break
        case 'StartMariaDB':
          aiStore.currentTask = new MariadbStartFail()
          aiStore.currentTask.next()
          break
        case 'StartMemcached':
          aiStore.currentTask = new MemcachedStartFail()
          aiStore.currentTask.next()
          break
        case 'HomebrewPhp7Issues':
          aiStore.currentTask = new BrewPHP7Issues()
          aiStore.currentTask.next()
          break
        case 'VersionManagerEmpty':
          aiStore.currentTask = new VersionManagerEmpty()
          aiStore.currentTask.next()
          break
        case 'VersionInstallSlow':
          aiStore.currentTask = new VersionInstallSlow()
          aiStore.currentTask.next()
          break
        case 'MacportInstall':
          aiStore.currentTask = new MacportInstall()
          aiStore.currentTask.next()
          break
        case 'HomebrewInstall':
          aiStore.currentTask = new HomebrewInstall()
          aiStore.currentTask.next()
          break
        case 'MysqlPassword':
          aiStore.currentTask = new MysqlPassword()
          aiStore.currentTask.next()
          break
      }
      return
    }
    const siteIssue = detectSiteError(v)
    if (siteIssue) {
      void handleSiteError(siteIssue)
      return
    }
    const dir = extractProjectPath(v)
    if (dir) {
      void analyzeProject(dir)
      return
    }
    const zh = appStore.config.setup.lang === 'zh'
    aiStore.chatList.push({
      user: 'ai',
      content: zh
        ? [
            '我可以帮你完成这些配置：',
            '1. 发送项目目录（例如 <b>C:\\Users\\you\\project</b>），我会识别技术栈并生成所需的 Web 服务器、运行时、数据库与缓存清单；',
            '2. 直接说“配置 Nginx / MySQL / Redis / Node.js”，打开对应服务的管理页；',
            '3. 说“创建站点”，进入建站引导。'
          ].join('<br>')
        : [
            'I can help with:',
            '1. Send a project folder (for example <b>C:\\Users\\you\\project</b>) to detect its stack and list the required web server, runtime, databases and cache;',
            '2. Say "Configure Nginx / MySQL / Redis / Node.js" to open that service;',
            '3. Say "Create a site" to start the site wizard.'
          ].join('<br>')
    })
    return
  }


  const detectSiteError = (text: string) => {
    const codeMatch = text.match(/\b(403|404|500|502|503|504)\b/)
    const domainMatch = text.match(/([a-z0-9][a-z0-9.-]*\.(?:test|local|localhost|dev|app|com|cn|net|io|xyz))/i)
    const siteIssue =
      /(站点|网站|域名|项目).{0,20}(报错|错误|打不开|无法访问|访问不了|异常)/i.test(text) ||
      /HTTP\s*ERROR/i.test(text) ||
      /(502|503|504|500)\s*(错误|bad gateway)/i.test(text)
    if (!codeMatch && !siteIssue) return null
    return {
      code: codeMatch ? Number(codeMatch[1]) : 502,
      domain: domainMatch?.[1] ?? ''
    }
  }

  const handleSiteError = async (issue: { code: number; domain: string }) => {
    const code = issue.code
    const domain = issue.domain
    const hosts = appStore.hosts ?? []
    const host =
      hosts.find((item) => item.name === domain) ??
      hosts.find((item) => (item.alias ?? '').split(/[s,]+/).includes(domain))
    const phpModule = brewStore.module('php')
    const phpItem =
      (host?.phpVersion
        ? phpModule.installed.find((item) => item.num === host.phpVersion)
        : undefined) ??
      phpModule.installed.find((item) => item.enable) ??
      phpModule.installed[0]
    const phpRunning = !!phpItem && !!(phpItem.running || phpItem.run || phpItem.pid)
    const webModules = ['nginx', 'apache', 'caddy', 'frankenphp']
    const web = webModules
      .map((flag) => {
        try {
          const module = brewStore.module(flag as any)
          const running = module.installed.some((item) => item.running || item.run || item.pid)
          return { flag, running }
        } catch {
          return null
        }
      })
      .filter(Boolean) as Array<{ flag: string; running: boolean }>
    const webRunning = web.some((item) => item.running)
    const phpLabel =
      phpItem?.version ||
      host?.phpVersionFull ||
      (host?.phpVersion ? String(host.phpVersion).split('').join('.') : '')
    const lines: string[] = []
    if (domain) {
      lines.push(
        host
          ? `已定位到站点 <b>${escapeHTML(domain)}</b>（${phpLabel ? `PHP ${escapeHTML(String(phpLabel))}` : '静态 / 自定义'}）`
          : `站点列表中没有找到 <b>${escapeHTML(domain)}</b>，请确认域名是否已保存生效。`
      )
    } else {
      lines.push('检测到站点访问异常，但没有识别到域名。可以把完整域名一起发给我。')
    }
    lines.push(
      `Web 服务器：${web.filter((item) => item.running).map((item) => item.flag).join('、') || '未运行'}`
    )
    lines.push(
      `PHP：${phpItem ? escapeHTML(phpItem.version) + (phpRunning ? '（运行中）' : '（未运行）') : '未安装'}`
    )
    if (code === 502) {
      if (phpItem && !phpRunning) {
        lines.push('502 最常见的原因是 PHP-FPM 未启动或站点使用的 PHP 版本不可用。建议先启动 PHP，再重新访问站点。')
      } else if (!webRunning) {
        lines.push('Web 服务器没有运行，站点无法被代理，请先启动 Nginx/Apache。')
      } else if (domain.includes('phpmyadmin')) {
        lines.push('phpMyAdmin 站点还需要确认：站点 PHP 版本与已安装版本一致，且 phpMyAdmin 文件完整。')
      } else {
        lines.push('若开启了全局 VPN，也可能出现 502，可先关闭 VPN 再试；同时检查站点与 PHP 错误日志。')
      }
    }
    if (code === 403) lines.push(I18nT('ai.type403'))
    else if (code === 404) lines.push(I18nT('ai.type404'))
    else if (code >= 500) lines.push(I18nT('ai.type502'))
    aiStore.chatList.push({
      user: 'ai',
      content: lines.join('<br>'),
      action: 'SiteErrorFix',
      siteError: {
        code,
        domain,
        hostId: host?.id,
        phpVersion: phpItem?.version,
        phpNum: phpItem?.num,
        phpInstalled: !!phpItem,
        phpRunning,
        webRunning
      }
    })
  }

  const escapeHTML = (text: string) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  const analyzeProject = async (dir: string) => {
    const zh = appStore.config.setup.lang === 'zh'
    const exists = await fs.existsSync(dir)
    if (!exists) {
      aiStore.chatList.push({
        user: 'ai',
        content: zh
          ? `没有找到目录：<b>${escapeHTML(dir)}</b><br>请确认路径存在，或直接把项目文件夹的完整路径发给我。`
          : `Folder not found: <b>${escapeHTML(dir)}</b><br>Check the path or send the full project folder path.`
      })
      return
    }
    let scan
    try {
      scan = await scanProject(dir)
    } catch (error: any) {
      aiStore.chatList.push({
        user: 'ai',
        content: zh
          ? `读取项目失败：${escapeHTML(`${error?.message ?? error}`)}`
          : `Failed to read the project: ${escapeHTML(`${error?.message ?? error}`)}`
      })
      return
    }
    const lines: string[] = []
    lines.push(
      zh
        ? `已分析项目 <b>${escapeHTML(scan.name)}</b>`
        : `Analyzed project <b>${escapeHTML(scan.name)}</b>`
    )
    lines.push(`${zh ? '目录' : 'Folder'}：${escapeHTML(scan.path)}`)
    lines.push(
      `${zh ? '技术栈' : 'Stack'}：${escapeHTML(scan.framework || scan.language || '未识别')}${scan.packageManager ? ` · ${scan.packageManager}` : ''}${scan.engine ? ` · Node ${escapeHTML(scan.engine)}` : ''}`
    )
    if (scan.port) lines.push(`${zh ? '建议端口' : 'Suggested port'}：${scan.port}`)
    lines.push(
      `${zh ? '需要准备' : 'Required'}：${scan.services.map((item) => escapeHTML(item.label)).join('、')}`
    )
    if (scan.notes.length) {
      lines.push(...scan.notes.map((note) => `· ${escapeHTML(note)}`))
    }
    lines.push(
      zh
        ? '可逐项打开配置，或一键启动已安装的数据库与缓存服务。'
        : 'Open each service to configure it, or start the installed databases and cache with one click.'
    )
    aiStore.chatList.push({
      user: 'ai',
      content: lines.join('<br>'),
      action: 'ProjectPlan',
      project: scan
    })
  }

  const executeText = (text: string) => {
    const value = text.trim()
    if (!value) return
    aiStore.chatList.push({
      user: 'user',
      content: value
    })
    content.value = ''
    checkContent(value)
  }

  const onQuickAction = (event: Event) => {
    executeText((event as CustomEvent<string>).detail)
  }

  const keyEvent = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      if (e.altKey || e.ctrlKey || e.metaKey) {
        content.value += '\n'
      } else {
        e?.stopPropagation?.()
        e?.preventDefault?.()
        const value = content.value.trim()
        if (value) executeText(value)
      }
    }
  }

  const submit = () => {
    keyEvent({
      key: 'Enter'
    } as any)
  }

  onMounted(() => {
    window.addEventListener('servbase-ai-quick', onQuickAction as any)
    const dom: HTMLElement = input?.value as any
    const textarea: HTMLTextAreaElement = dom?.querySelector('input') as any
    textarea?.addEventListener('keydown', keyEvent)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('servbase-ai-quick', onQuickAction as any)
    const dom: HTMLElement = input?.value as any
    const textarea: HTMLTextAreaElement = dom?.querySelector('input') as any
    textarea?.removeEventListener('keydown', keyEvent)
  })

  const onShow = () => {
    console.log('onShow !!!')
    el?.value?.focus()
    content.value = ' '
  }

  defineExpose({
    onShow
  })
</script>
