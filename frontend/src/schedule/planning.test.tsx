import { describe, expect, it } from 'vitest'
import type { Review } from '../api'
import { aggregateWorkload, allReviews, day, groupBoards, isOverdue, periodFor, planningConcerns, summaries, workloadBuckets,
  type ScheduleBoard } from './planning'

const scheduled:Review={id:1,kind:'Schematic Review',state:'In-Review',date:'2027-06-15',
  review_start_date:null,effective_review_start_date:'2027-06-08',url:null,
  assignments:[{reviewer_id:2,reviewer_name:'Two',allocation_status:'Allocated'}]}
const board:ScheduleBoard={id:1,identifier:'SRC10001',board_name:'Mixed board',active:true,board_types:['RF','Digital'],
  programs:[{id:10,name:'Atlas'},{id:11,name:'Meridian'}],board_ri_ids:[2,3],schematic_ri_id:2,layout_ri_id:null,
  reviews:[scheduled,{...scheduled,id:2,assignments:[],state:'Working Action Items'}]}
const names=new Map([[2,'Two'],[3,'Three']])

describe('engineering planning',()=>{
  it('groups by each relationship while preserving unique summary counts and unassigned reviewers',()=>{
    expect(groupBoards([board],'program',names).map(group=>group.label)).toEqual(['Atlas','Meridian'])
    expect(groupBoards([board],'type',names).map(group=>group.label)).toEqual(['Digital','RF'])
    expect(groupBoards([board],'board',names).map(group=>group.label)).toEqual(['Three','Two'])
    expect(groupBoards([board],'layout',names).map(group=>group.label)).toEqual(['Unassigned'])
    expect(groupBoards([board],'reviewer',names).map(group=>[group.label,group.boards[0].reviews[0].id])).toEqual([
      ['Two',1],['Unassigned',2],
    ])
    expect(summaries([board],allReviews([board]),day('2027-06-15'))).toMatchObject({active:1,next30:2,overdue:0})
  })

  it('separates overdue and missing dates from completed reviews',()=>{
    expect(isOverdue(scheduled,day('2027-06-16'))).toBe(true)
    expect(isOverdue({...scheduled,state:'Complete'},day('2027-06-16'))).toBe(false)
    const missing={...board,reviews:[{...scheduled,date:null,effective_review_start_date:null}]}
    expect(summaries([missing],allReviews([missing]),day('2027-06-15')).unscheduled).toBe(1)
  })

  it('counts each review once per person and places preparation and meetings in different intervals',()=>{
    const buckets=workloadBuckets(periodFor(day('2027-06-15'),'month'),'week')
    const events=allReviews([board])
    const preparations=aggregateWorkload(events,buckets,['board','reviewer','schematic'],'preparation',[2])
    const meetings=aggregateWorkload(events,buckets,['board','reviewer','schematic'],'meetings',[2])
    expect([...preparations[0].cells.values()].map(items=>items.length)).toEqual([2,2])
    expect([...meetings[0].cells.values()].map(items=>items.length)).toEqual([2])
    expect(aggregateWorkload(events,buckets,['layout'],'meetings',[])).toEqual([])
  })

  it('reports potential same-day, program, and preparation concentrations without duplicate role contributions',()=>{
    const concerns=planningConcerns(allReviews([board]),names,2)
    expect(concerns).toContainEqual({kind:'Same-day personnel reviews',label:'Two',date:day('2027-06-15'),count:2})
    expect(concerns.filter(item=>item.kind==='Same-day program reviews')).toHaveLength(2)
    expect(concerns.some(item=>item.kind==='Overlapping preparation')).toBe(true)
    expect(concerns.some(item=>item.kind==='Month concentration')).toBe(true)
    const early=planningConcerns(allReviews([board]),names,2,{start:day('2027-06-08'),end:day('2027-06-10')})
    expect(early.map(item=>item.kind)).toEqual(['Month concentration','Overlapping preparation','Overlapping preparation'])
  })
})
