ServerEvents.recipes(e => {
  e.remove({ id: 'mod:mixing/lettuce_x' })
  e.remove({ id: 'mod:mixing/noise_3' })
  // e.remove({ id: 'mod:mixing/cabbage_x' })  旧方案，已弃用
})
