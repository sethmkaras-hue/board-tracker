import { expect, signIn, sortBoards, test } from '../workflows'

test('@review @performance stress dashboard and board sorting',async ({page},info)=>{
  test.skip(process.env.UI_REVIEW_PROFILE!=='stress','Run with the 2,000-board synthetic profile.')
  const stats:Record<string,number>={}
  await signIn(page)
  const start=performance.now()
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Review state distribution'})).toBeVisible()
  stats.dashboard_ms=Math.round(performance.now()-start)
  const count=await (await page.request.get('/api/boards?limit=1')).json()
  expect(count.total).toBe(2000)
  const boards=performance.now()
  await page.goto('/boards')
  await expect(page.getByRole('cell',{name:'SRC10000',exact:true})).toBeVisible()
  stats.boards_ms=Math.round(performance.now()-boards)
  const sorting=performance.now()
  await sortBoards(page,'Board identifier')
  await expect(page.getByRole('cell',{name:'SRC11999',exact:true})).toBeVisible()
  stats.sort_ms=Math.round(performance.now()-sorting)
  await info.attach('timings',{body:JSON.stringify(stats,null,2),contentType:'application/json'})
  for(const [operation,value] of Object.entries(stats))expect(value,operation).toBeLessThan(5000)
})
