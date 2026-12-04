import { join } from 'node:path'
import type { Page, TestInfo } from '@playwright/test'
import { expect, setColumn, signIn, test } from '../workflows'
import { expectCompactRows, expectInsideViewport, expectNoPageOverflow, expectPinnedIdentifier } from './layout'

const dimensions=[[1920,1080],[1440,900],[1280,720]] as const
const profile=process.env.UI_REVIEW_PROFILE
test.describe.configure({timeout:60_000})
const fixed=new Date('2027-06-01T12:00:00Z')

async function capture(page:Page,info:TestInfo,name:string) {
  const file=name+'.png'
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined))
  if(process.env.UI_REVIEW_VISUAL_MODE==='compare'){
    await expect(page).toHaveScreenshot(file,{animations:'disabled',maxDiffPixelRatio:0.001})
  }else{
    const path=join(info.outputDir,file)
    await page.screenshot({path,animations:'disabled'})
    await info.attach(name,{path,contentType:'image/png'})
  }
}

for(const [width,height] of dimensions)for(const theme of ['dark','light']){
  const variant=`${width}x${height}-${theme}`
  test(`@review @visual @populated ${variant}`,async ({page},info)=>{
    test.skip(profile!=='typical','Run with the typical synthetic profile.')
    await page.setViewportSize({width,height})
    await page.addInitScript(theme=>localStorage.setItem('theme',theme),theme)
    await page.clock.setFixedTime(fixed)
    await signIn(page)
    await expect(page.getByRole('heading',{name:'Review state distribution'})).toBeVisible()
    await expectNoPageOverflow(page)
    await capture(page,info,'dashboard-'+variant)

    await page.goto('/boards?sort=identifier')
    for(const label of ['Associated programs','Layout RI','Schematic RI','Functional Overview Review status',
      'Detailed Design Review status','Schematic Review date','Artwork Review status','Export Classification Complete']){
      await setColumn(page,label)
    }
    await expectCompactRows(page.locator('.boards-table'))
    await expectPinnedIdentifier(page)
    await expectNoPageOverflow(page)
    await capture(page,info,'dense-boards-'+variant)

    await page.getByRole('button',{name:'Columns',exact:true}).click()
    await expectInsideViewport(page.locator(':popover-open'))
    await capture(page,info,'columns-'+variant)
    await page.keyboard.press('Escape')

    await page.getByRole('button',{name:'New board'}).click()
    await expectInsideViewport(page.getByRole('dialog'))
    await capture(page,info,'board-modal-'+variant)
    page.once('dialog',dialog=>dialog.accept())
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()

    await page.locator('.boards-table tbody .board-link').first().click()
    await expect(page.getByRole('heading',{name:'SRC10000',exact:true})).toBeVisible()
    await capture(page,info,'board-details-'+variant)

    await page.goto('/programs/1')
    const timeline=page.getByRole('region',{name:'Program Review Timeline'})
    await expect(timeline.getByRole('img').first()).toBeVisible()
    // Overlapping review dates must occupy distinct focus targets on the same board.
    const row=timeline.locator('.program-review-row').first()
    const positions=await row.getByRole('img').evaluateAll(markers=>markers.map(marker=>marker.getBoundingClientRect().top))
    expect(new Set(positions).size).toBe(positions.length)
    await expectNoPageOverflow(page)
    await capture(page,info,'program-overview-'+variant)
    await timeline.evaluate(element=>{
      element.scrollIntoView({block:'start'})
      window.scrollBy(0,-76)
    })
    await capture(page,info,'program-timeline-'+variant)

    await page.goto('/schedule?anchor=2027-06-15&group=program')
    const schedule=page.getByRole('region',{name:'Engineering review timeline'})
    await expect(schedule.locator('.schedule-marker').first()).toBeVisible()
    await expectNoPageOverflow(page)
    const overlaps=await schedule.locator('.schedule-board-row').evaluateAll(rows=>rows.some(row=>{
      const markers=Array.from(row.querySelectorAll('.schedule-marker'),element=>element.getBoundingClientRect())
      return markers.some((a,index)=>markers.slice(index+1).some(b=>a.top<b.bottom&&b.top<a.bottom&&a.left<b.right&&b.left<a.right))
    }))
    expect(overlaps).toBe(false)
    await capture(page,info,'engineering-schedule-'+variant)
    await page.getByRole('button',{name:'Personnel Workload'}).click()
    await expect(page.getByRole('region',{name:'Personnel workload heatmap'})).toBeVisible()
    await expectNoPageOverflow(page)
    await capture(page,info,'engineering-workload-'+variant)
  })

  test(`@review @visual @empty ${variant}`,async ({page},info)=>{
    test.skip(profile!=='empty','Run with the empty synthetic profile.')
    await page.setViewportSize({width,height})
    await page.addInitScript(theme=>localStorage.setItem('theme',theme),theme)
    await page.clock.setFixedTime(fixed)
    await signIn(page,'/boards')
    await expect(page.getByText(/No boards match/)).toBeVisible()
    await capture(page,info,'empty-boards-'+variant)
    await page.goto('/schedule')
    await expect(page.getByText('No boards match the selected filters.')).toBeVisible()
    await capture(page,info,'empty-schedule-'+variant)
    if(width===1440){
      let release!:()=>void
      const pending=new Promise<void>(resolve=>{release=resolve})
      await page.route('**/api/boards?**',async route=>{
        await pending
        await route.fulfill({status:503,json:{detail:'Synthetic service unavailable'}})
      })
      try{
        await page.goto('/boards?q=synthetic')
        await expect(page.getByRole('status',{name:'Loading'})).toBeVisible()
        await capture(page,info,'loading-boards-'+variant)
      }finally{release()}
      await expect(page.getByRole('alert')).toHaveText('Synthetic service unavailable')
      await capture(page,info,'boards-error-'+variant)
    }
  })
}
