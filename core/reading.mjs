// While the person reads or types under a question that would run out, its time stands still. That is a hold of its own: other
// things that let go, such as the end of ⌃⌘ or words the microphone drops, must not start the clock again behind their back.
// It ends when the bar says so, when the question is gone, or when the bar has not been heard of for too long.
export function reading(app, questions) {
  let id = null; const letGo = app.letGo.bind(app), mine = () => id !== null && questions.first?.id === id
  app.letGo = () => { if (!mine()) letGo() }
  return { hold: q => { id = String(q); app.hold() }, free: q => { if (q === undefined || String(q) === id) id = null }, get on() { return mine() } }
}
