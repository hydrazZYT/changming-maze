import { createEventBus } from './engine/events.js'
import { createGameState } from './engine/state.js'
import { createRenderer } from './engine/renderer.js'
import { createInput } from './engine/input.js'
import { createCameraRig } from './engine/camera-rig.js'
import { createDiagnostics } from './engine/diagnostics.js'
import { createWorld, createWorldAtmosphere } from './world/index.js'
import { createFireSeeds } from './game/fire-seeds.js'
import { createInteraction } from './game/interaction.js'
import { createHud } from './ui/hud.js'
// 【E区新增 1】引入音频模块
import { AudioManager } from './audio/AudioManager.js'

const canvas = document.querySelector('#scene')
const placeholder = document.querySelector('.placeholder')

function fail(message, detail) {
  console.error('[changming]', message, detail || '')
  if (placeholder) {
    placeholder.innerHTML = `<h1>长明</h1><p>${message}<br>${detail || '请使用支持 WebGL2 的 Chrome / Edge'}</p>`
  }
  document.body.dataset.ready = 'error'
}

try {
  if (!canvas) throw new Error('找不到 #scene canvas')

  const params = new URLSearchParams(window.location.search)
  const seedParam = Number(params.get('seed'))
  const seed = Number.isFinite(seedParam) && seedParam > 0 ? seedParam : 20261205

  const events = createEventBus()
  const state = createGameState({ seed, quality: 'high' })

  const renderer = createRenderer(canvas, { quality: state.quality })
  const input = createInput(canvas)

  // 【E区新增 2】初始化音频管理器并挂载到 window
  const audio = new AudioManager()
  window.changming = window.changming || {}
  window.changming.audio = audio

  // 【E区新增 3】首次点击解锁浏览器音频
  document.addEventListener('pointerdown', () => {
    audio.init()
  }, { once: true })

  // 【E区新增 4】监听交互事件，触发对应音效
  events.on('seed:collect', () => audio.playPickup())
  events.on('gate:unlock', () => audio.playDoor())
  // ========================================

  const atmosphere = createWorldAtmosphere(renderer.scene, renderer.renderer, {
    seed,
  })
  const world = createWorld({
    scene: renderer.scene,
    seed,
    renderer: renderer.renderer,
    quality: state.quality,
  })
  const cameraRig = createCameraRig({
    camera: renderer.camera,
    input,
    collisionWorld: world.collision,
    getGroundHeight: world.getGroundHeight,
    initialPosition: {
      x: world.entrance.position.x,
      y: 1.62,
      z: world.entrance.position.z,
    },
  })
  cameraRig.setLook(0, -0.035)

  const hud = createHud({ state, events })
  const fireSeeds = createFireSeeds({
    scene: renderer.scene,
    world,
  })
  const interaction = createInteraction({
    camera: renderer.camera,
    cameraRig,
    input,
    world,
    fireSeeds,
    state,
    events,
    hud,
  })

  // 临时：UI 的开始按钮还没接入；先把引擎骨架放到 playing，方便冒烟测试。
  state.phase = 'playing'
  state.checkpoint = {
    col: world.entrance.cell.col,
    row: world.entrance.cell.row,
  }

  const diagnostics = createDiagnostics({
    state,
    renderer,
    cameraRig,
    events,
    interaction,
    fireSeeds,
    world,
  })

  window.addEventListener('resize', () => renderer.resize())

    let elapsed = 0
  let activeRegion = ''
  let stepAccumulator = 0 // 【新增】脚步声计时器

  renderer.start((dt) => {
    elapsed += dt
    cameraRig.update(dt)
    fireSeeds.update(dt, elapsed)
    interaction.update(dt)
    world.update(elapsed, dt)

    // ================= 【新增】脚步声逻辑 =================
    // 判断当前是否按下了移动键 (W/A/S/D)
    const isMoving = 
      input.isDown('KeyW') || 
      input.isDown('KeyA') || 
      input.isDown('KeyS') || 
      input.isDown('KeyD')
    
    if (isMoving) {
      stepAccumulator += dt
      if (stepAccumulator > 0.45) { // 每 0.45 秒响一次
        audio.playStep()
        stepAccumulator = 0
      }
    } else {
      stepAccumulator = 0 // 停下时重置计时器
    }
    // =====================================================

    const position = cameraRig.getPosition()
    const regionName = world.getRegionAt(position.x, position.z).name
    if (regionName !== activeRegion) {
      activeRegion = regionName
      hud.setRegion(regionName)
    }
  })

  // 方便控制台排查；正式模块接入后可以删。
  window.__changming = {
    renderer,
    input,
    cameraRig,
    world,
    atmosphere,
    fireSeeds,
    interaction,
    hud,
    events,
    state,
    diagnostics,
  }
} catch (error) {
  fail('引擎启动失败', error instanceof Error ? error.message : String(error))
}