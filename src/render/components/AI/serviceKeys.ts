export type ServiceQuickKey = {
  tips: string[][]
  txt: string
  task: 'OpenService'
  module: string
  label: string
}

const SERVICES: Array<{ module: string; label: string; en: string }> = [
  { module: 'nginx', label: 'Nginx', en: 'Nginx' },
  { module: 'apache', label: 'Apache', en: 'Apache' },
  { module: 'php', label: 'PHP', en: 'PHP' },
  { module: 'node', label: 'Node.js', en: 'Node.js' },
  { module: 'python', label: 'Python', en: 'Python' },
  { module: 'java', label: 'Java', en: 'Java' },
  { module: 'mysql', label: 'MySQL', en: 'MySQL' },
  { module: 'mariadb', label: 'MariaDB', en: 'MariaDB' },
  { module: 'postgresql', label: 'PostgreSQL', en: 'PostgreSQL' },
  { module: 'mongodb', label: 'MongoDB', en: 'MongoDB' },
  { module: 'redis', label: 'Redis', en: 'Redis' },
  { module: 'memcached', label: 'Memcached', en: 'Memcached' },
  { module: 'caddy', label: 'Caddy', en: 'Caddy' }
]

export const ServiceAIKeys = (lang: string): ServiceQuickKey[] => {
  const zh = lang === 'zh'
  return SERVICES.map((service) => ({
    tips: zh
      ? [['配置', '设置', '管理', '打开'], [service.label.toLowerCase(), service.module]]
      : [
          ['configure', 'config', 'setup', 'manage', 'open'],
          [service.label.toLowerCase(), service.module]
        ],
    txt: zh ? `配置 ${service.label}` : `Configure ${service.en}`,
    task: 'OpenService',
    module: service.module,
    label: service.en
  }))
}
