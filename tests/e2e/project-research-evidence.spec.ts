import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

const locales = [
  {
    name: 'zh-CN',
    home: '/',
    works: '/works/',
    research: '/research/',
    projectTitle: 'Trusted Garden',
    removedRequestLabel: '代码未公开，可邮件索取',
    worksWorld: '3 个持续构建的小世界'
  },
  {
    name: 'zh-HK',
    home: '/zh-hk/',
    works: '/zh-hk/works/',
    research: '/zh-hk/research/',
    projectTitle: 'Trusted Garden',
    removedRequestLabel: '程式碼未公開，可電郵索取',
    worksWorld: '3 個持續建構的小世界'
  },
  {
    name: 'en',
    home: '/en/',
    works: '/en/works/',
    research: '/en/research/',
    projectTitle: 'Trusted Garden',
    removedRequestLabel: 'Code is not public; available on request by email.',
    worksWorld: 'Three evolving project worlds'
  }
] as const

const liveUrl = 'https://trusted-garden.yance.me/'
const sourceUrl = 'https://github.com/yance7/trusted-garden'
const paperUrl = 'https://www.bio-conferences.org/articles/bioconf/abs/2026/30/bioconf_icbb2026_02029/bioconf_icbb2026_02029.html'
const contactHref = 'mailto:yc@yance.me'

for (const locale of locales) {
  test(`Works presents Trusted Garden with localized, verified links: ${locale.name}`, async ({ page }) => {
    await page.goto(locale.works)
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')

    const projects = page.locator('.showcase')
    await expect(projects).toHaveCount(3)
    await expect(projects.nth(0)).toHaveAttribute('data-project', 'fresheye')
    await expect(projects.nth(1)).toHaveAttribute('data-project', 'trusted-garden')
    await expect(projects.nth(2)).toHaveAttribute('data-project', 'ap-microeconomics-notes')

    const garden = page.locator('#project-trusted-garden')
    await expect(garden.locator('.sc-identity h3 > span')).toHaveText(locale.projectTitle)
    await expect(garden.locator('.sc-wordmark')).toHaveCount(0)
    await expect(garden.locator('.sc-desc')).toContainText('Three.js')
    await expect(garden.locator('.sc-desc')).toContainText('TypeScript')
    await expect(garden.locator('.sc-desc')).toContainText('Vite')
    await expect(garden.locator(`.sc-actions a[href="${liveUrl}"]`)).toHaveCount(1)
    await expect(garden.locator(`.sc-actions a[href="${sourceUrl}"]`)).toHaveCount(1)
    await expect(garden.locator('.sc-proof-row')).toHaveCount(0)
    await expect(garden.locator('iframe, img')).toHaveCount(0)
    await expect(garden.locator('a[href=""]')).toHaveCount(0)

    const unsafeExternalLinks = await garden.locator('a[target="_blank"]').evaluateAll((links) => links
      .filter((link) => {
        const rel = link.getAttribute('rel')?.split(/\s+/) ?? []
        return !rel.includes('noopener') || !rel.includes('noreferrer')
      })
      .map((link) => (link as HTMLAnchorElement).href))
    expect(unsafeExternalLinks).toEqual([])

    const primaryAction = garden.locator(`.sc-actions a[href="${liveUrl}"]`)
    await primaryAction.focus()
    await expect(primaryAction).toBeFocused()
  })

  test(`home keeps its existing featured project filter: ${locale.name}`, async ({ page }) => {
    await page.goto(locale.home)
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
    await expect(page.locator('#selected-work .focus-product')).toHaveCount(1)
    await expect(page.locator('#selected-work .focus-product')).not.toContainText('Trusted Garden')
    await expect(page.locator(`#home-worlds .world-card[href="${locale.works}"]`)).toContainText(locale.worksWorld)
  })

  test(`research HTML retains evidence and contact without the code request: ${locale.name}`, async ({ request }) => {
    const response = await request.get(locale.research)
    expect(response.ok()).toBe(true)
    const html = await response.text()
    expect(html).toContain('id="multimodal-feeding"')
    expect(html.includes(locale.removedRequestLabel), 'code-request label in the static HTML').toBe(false)
    expect(html).toContain(`href="${paperUrl}"`)
    expect(html).toContain(`href="${contactHref}"`)
  })

  test(`research keyboard order moves from feeding methodology to the maize paper: ${locale.name}`, async ({ page }) => {
    await page.goto(locale.research)
    await waitForHydration(page)
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')

    const feeding = page.locator('#multimodal-feeding')
    const maize = page.locator('#corn-growth')
    const feedingMethod = feeding.locator('.tl-method > summary')
    const maizeMethod = maize.locator('.tl-method > summary')
    const maizeActions = maize.locator('.tl-actions')
    const maizeCitation = maizeActions.getByRole('button')
    const maizePaper = maizeActions.getByRole('link')

    await feedingMethod.focus()
    await expect(feedingMethod).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(maizeMethod).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(maizeCitation).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(maizePaper).toBeFocused()

    await expect(feeding).not.toContainText(locale.removedRequestLabel)
    await expect(feeding.locator('.tl-actions')).toHaveCount(0)
    await expect(feeding.locator('.tl-proof')).toHaveCount(0)
    await expect(maize.locator('.tl-doi')).toContainText('10.1051/bioconf/202623702029')
    await expect(maizePaper).toHaveAttribute('href', paperUrl)
    await expect(page.getByRole('contentinfo').locator(`a[href="${contactHref}"]`)).toHaveCount(1)
  })
}
