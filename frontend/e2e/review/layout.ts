import { expect, type Locator, type Page } from '@playwright/test'

export async function expectNoPageOverflow(page:Page) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),
    'Horizontal overflow must stay inside a scrollable region').toBeLessThanOrEqual(1)
}

export async function expectInsideViewport(locator:Locator) {
  await expect(locator).toBeVisible()
  expect(await locator.evaluate(element=>{
    const bounds=element.getBoundingClientRect()
    return bounds.left>=-1&&bounds.top>=-1&&bounds.right<=innerWidth+1&&bounds.bottom<=innerHeight+1
  }), 'control fits in viewport').toBe(true)
}

export async function expectPinnedIdentifier(page:Page) {
  const scroller=page.locator('.table-scroll').filter({has:page.locator('.boards-table')})
  const first=page.locator('.boards-table td[data-column=identifier]').first()
  const before=await first.boundingBox()
  expect(before).not.toBeNull()
  const scroll=await scroller.evaluate(element=>{
    element.scrollLeft=element.scrollWidth
    return element.scrollLeft
  })
  expect(scroll,'the dense table really scrolls').toBeGreaterThan(0)
  const after=await first.boundingBox()
  expect(Math.abs(after!.x-before!.x)).toBeLessThanOrEqual(1)
  await scroller.evaluate(element=>{element.scrollLeft=0})
}

export async function expectCompactRows(table:Locator) {
  const heights=await table.locator('tbody tr').evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().height))
  expect(heights.length).toBeGreaterThan(0)
  expect(Math.max(...heights),'compact rows should remain single-line').toBeLessThanOrEqual(45)
}
