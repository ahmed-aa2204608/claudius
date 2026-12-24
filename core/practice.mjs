// Practice driver: a pretend desk of cards and trays. It touches nothing real.
// A real screen driver has the same three members: tools, observe() and perform().
import { EventEmitter } from 'node:events'

const COLOURS = ['teal', 'amber', 'plum']
const SHAPES = ['circle', 'square', 'star']

export class PracticeDesk extends EventEmitter {
  constructor({ stepMs = 450 } = {}) { super(); this.stepMs = stepMs; this.reset() }

  reset() {
    this.cards = []
    let n = 1
    for (let i = 0; i < 4; i++) for (const colour of COLOURS)
      this.cards.push({ id: `card${n++}`, colour, shape: SHAPES[(n + i) % 3], tray: null })
    this.emit('change')
  }

  observe() {
    return { trays: ['left', 'middle', 'right', 'desk'], cards: this.cards.map(c => ({ ...c, tray: c.tray ?? 'desk' })) }
  }

  async call(name, args, hands) {
    if (name === 'look') return this.observe()
    if (name === 'act' && Array.isArray(args.steps)) return hands.run(args.steps)
    return { error: `Unknown tool: ${name}` }
  }

  async perform({ card, to }) {
    const c = this.cards.find(x => x.id === card)
    if (!c) return { ok: false, message: `There is no card called ${card}` }
    if (!['left', 'middle', 'right', 'desk'].includes(to)) return { ok: false, message: `There is no tray called ${to}` }
    await new Promise(r => setTimeout(r, this.stepMs))
    c.tray = to === 'desk' ? null : to
    this.emit('change')
    return { ok: true, message: `${card} is in ${to}` }
  }

  tools = [
    { name: 'look', description: 'See every card, its colour, shape and which tray it is in.', inputSchema: { type: 'object', properties: {} } },
    {
      name: 'act',
      description: 'Move cards, in order. Send every step you already know in one call. If the result says new_instruction, read what the user said before acting again.',
      inputSchema: {
        type: 'object', required: ['steps'],
        properties: { steps: { type: 'array', minItems: 1, maxItems: 30, items: {
          type: 'object', required: ['card', 'to'],
          properties: { card: { type: 'string' }, to: { type: 'string', enum: ['left', 'middle', 'right', 'desk'] } } } } }
      }
    }
  ]
}
