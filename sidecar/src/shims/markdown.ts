import MarkdownIt from 'markdown-it'

const renderer = new MarkdownIt({
  html: true,
  linkify: true,
  breaks: true,
  typographer: true
})

export const createMarkdownRenderer = () => ({
  render: (source: string) => renderer.render(source)
})
