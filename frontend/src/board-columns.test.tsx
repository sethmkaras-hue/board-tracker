import { describe, expect, it } from 'vitest'
import { columnVisibility } from './board-columns'

describe('board column preferences',()=>{
  it('defaults new users to Board Name and Board RI',()=>{
    expect(columnVisibility(null)).toMatchObject({
      board_name:true, board_ri_ids:true, schematic_ri_id:false, layout_ri_id:false,
    })
  })

  it('preserves legacy visibility overrides and previously implicit columns',()=>{
    expect(columnVisibility({created_at:true,maturity:false,layout_ri_id:true})).toMatchObject({
      created_at:true, maturity:false, layout_ri_id:true, schematic_ri_id:true,
      board_name:false, board_ri_ids:false,
    })
  })

  it('round trips a current configuration',()=>{
    const current={...columnVisibility(null),board_name:false,schematic_ri_id:true}
    expect(columnVisibility(current)).toEqual(current)
  })
})
