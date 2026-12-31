const english = document.documentElement.lang === 'en'
const filters = document.querySelectorAll('[data-filter]')
const rows = document.querySelectorAll('[data-change]')

const sheet = document.querySelector('.sheet')
const finding = sheet.querySelector('.finding')
const findings = english ? {
  fix: 'Revision 3 preserves Chinese punctuation and returns LABEL: (empty) for empty text.',
  fail: 'The new revision joins two lines. Check the original response against the expected line break.',
} : {
  fix: '修订 3 保留了中文标点，空文本也按预期返回 LABEL: (empty)。',
  fail: '修订 3 将两行文本合并成了一行。打开报告，核对原始回复中的换行符。',
}
const reserveSpace = () => {
  sheet.style.minHeight = ''
  if (!finding.hidden) return
  sheet.style.minHeight = sheet.offsetHeight + 'px'
}
window.addEventListener('resize', reserveSpace)
reserveSpace()
for (const button of filters) {
  button.addEventListener('click', () => {
    const filter = button.dataset.filter
    for (const item of filters) item.setAttribute('aria-pressed', String(item === button))
    finding.textContent = findings[filter] || ''
    finding.hidden = filter === 'all'
    for (const row of rows) row.hidden = filter !== 'all' && row.dataset.change !== filter
  })
}

const screenImage = document.querySelector('#screen')
const choices = document.querySelectorAll('[data-slide]')
const images = new URL('images/', document.currentScript.src)
const caption = document.querySelector('.mobile-description')
const viewer = document.querySelector('#viewer')
const enlarged = viewer.querySelector('img')
const title = viewer.querySelector('strong')
let activeSlide = 0
function selectSlide(index) {
  activeSlide = (index + choices.length) % choices.length
  const button = choices[activeSlide]
  const source = new URL(button.dataset.slide + '.png', images)
  screenImage.src = source.href
  screenImage.parentElement.href = source.href
  caption.textContent = button.querySelector('span').textContent
  screenImage.alt = button.querySelector('strong').textContent
  for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === button))
  if (viewer.open) {
    title.textContent = screenImage.alt
    enlarged.src = source.href
    enlarged.alt = screenImage.alt
    enlarged.parentElement.scrollTo(0, 0)
  }
}
choices.forEach((button, index) => button.addEventListener('click', () => selectSlide(index)))
screenImage.parentElement.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || typeof viewer.showModal !== 'function') return
  event.preventDefault()
  viewer.showModal()
  selectSlide(activeSlide)
})
viewer.querySelectorAll('[data-step]').forEach(button => {
  button.addEventListener('click', () => selectSlide(activeSlide + Number(button.dataset.step)))
})
viewer.querySelector('#dismiss').addEventListener('click', () => viewer.close())
viewer.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    selectSlide(activeSlide + (event.key === 'ArrowRight' ? 1 : -1))
  }
})

let dismiss
const notice = document.querySelector('#notice span')
document.querySelector('#notice button').addEventListener('click', () => { notice.textContent = '' })
for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const code = button.closest('.command').querySelector('code')
    try {
      await navigator.clipboard.writeText(code.textContent)
      notice.textContent = english ? 'Copied' : '已复制'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      notice.textContent = english ? 'Text selected. Copy it manually.' : '已选中命令，请手动复制'
    }
    clearTimeout(dismiss)
    dismiss = setTimeout(() => { notice.textContent = '' }, 3000)
  })
}
