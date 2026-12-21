// The manifesto, furthest left: what the four levels mean. Each is a stop on one line, from the biggest
// interchange to the smallest halt.
const CREDO: [string, [string, string, string][]][] = [
  ['Things', [
    ['Big things', 'The things that, looking back, define my path.', 'Graduating. Starting a new job. Moving to a new city.'],
    ['Main things', 'The things I care about.', 'A concert with someone you love. A side project for a friend.'],
    ['All things', 'The things that, done together, add up to the ones I care about.', 'The weekly calls that keep a project at work on track.'],
    ['Trivial things', 'The things that just have to get done. They set me up so the All things go well, and those in turn are the building blocks of the Main things.', 'Getting to work, preparing things, studying.'],
  ]],
  ['Paths', [
    ['Path', 'A line of my life that runs on its own. It can split into sub-paths. An event that belongs to more paths is where they meet.', 'Work, with one sub-path for each company.'],
    ['Period', 'A stretch of time on one path, with a name. It grows out of the side of its line, from where it starts to where it ends.', 'A thesis, on the path of your studies.'],
  ]],
]
export function Manifesto({ open }: { open: boolean }) {
  return (
    <>
      <p className="ghost page-ghost left m" style={{ '--x': 'calc(-1 * var(--xm, 200vw))', '--at': -2 }} aria-hidden="true">manifesto</p>
      <section className="page manifesto" style={{ '--at': -2 }} aria-label="manifesto" aria-hidden={!open} inert={!open}>
        {CREDO.map(([part, steps], j) => (
          <section key={part}>
            <h2>{part}</h2>
            <ol>
              {steps.map(([name, text, eg], k) => (
                <li key={name} style={{ '--k': j ? 1 : k }}>
                  <h3>{name}</h3>
                  <p>{text}</p>
                  <p className="eg">{eg}</p>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </section>
    </>
  )
}
