// The demo life: a fictional person, invented for this repo. w: 1 routine, 2 notable, 3 milestone.
// `npm run demo` reads it straight in the browser; the server can also seed it (LINES_MODE=demo ... seed-demo).
import type { LifeEvent, LineDef, Note, Period, Person } from './types.ts'
export const TODAY = '2026-12-13'
export const HORIZON = '9999-12-31'

export const LINES: LineDef[] = [
  { id: 'vita', name: 'Life', code: 'V', emoji: '🌱', color: '#F1EEE6' },

  { id: 'studio', parent: 'vita', name: 'Study', code: 'S', emoji: '📚', color: '#F2B705', to: '2023-07-14' },
  { id: 's-school', parent: 'studio', name: 'Design school', code: 'S1', to: '2021-06-30' },
  { id: 's-master', parent: 'studio', name: 'Master in interaction', code: 'S2', to: '2023-07-14' },

  { id: 'lavoro', parent: 'vita', name: 'Work', code: 'L', emoji: '💼', color: '#E4322B' },
  { id: 'l-free', parent: 'lavoro', name: 'Freelance', code: 'L1', to: '2023-02-28' },
  { id: 'l-north', parent: 'lavoro', name: 'Studio North', code: 'L2', to: '2025-09-30' },
  { id: 'l-field', parent: 'lavoro', name: 'Fieldnote', code: 'L3', emoji: '🧭' },

  { id: 'persone', parent: 'vita', name: 'People', code: 'P', emoji: '👥', color: '#1FA05A' },
  { id: 'p-family', parent: 'persone', name: 'Family', code: 'P1', emoji: '🏠' },
  { id: 'p-friends', parent: 'persone', name: 'Friends', code: 'P2' },
  { id: 'p-maya', parent: 'persone', name: 'Maya', code: 'P3', emoji: '💛' },
  { id: 'p-nights', parent: 'persone', name: 'Gigs and nights out', code: 'P4' },

  { id: 'benessere', parent: 'vita', name: 'Wellbeing', code: 'B', emoji: '🏃', color: '#2C7BE5' },
  { id: 'b-body', parent: 'benessere', name: 'Body', code: 'B1' },
  { id: 'b-mind', parent: 'benessere', name: 'Mind', code: 'B2', emoji: '🧠' },

  { id: 'altrove', parent: 'vita', name: 'Elsewhere', code: 'A', emoji: '✈️', color: '#F07F2D' },

  { id: 'cantieri', parent: 'vita', name: 'Side projects', code: 'C', emoji: '🛠️', color: '#A866D1' },
  { id: 'c-apps', parent: 'cantieri', name: 'Small apps', code: 'C1' },
  { id: 'c-lines', parent: 'cantieri', name: 'Lines', code: 'C2', emoji: '〰️' },
]

export const EVENTS = ([
  // Study
  ['2020-09-21', 'First day of design school', ['s-school'], 3],
  ['2020-10-05', 'Typography I', ['s-school'], 1],
  ['2020-11-16', 'Grid systems workshop', ['s-school'], 2],
  ['2021-01-25', 'Portfolio review', ['s-school'], 1],
  ['2021-03-08', 'Poster series, Swiss style', ['s-school'], 2],
  ['2021-04-19', 'Motion basics', ['s-school'], 1],
  ['2021-06-28', 'Diploma show', ['s-school', 'p-family'], 3],
  ['2021-09-27', 'Master starts', ['s-master'], 3],
  ['2021-10-11', 'Research methods', ['s-master'], 1],
  ['2021-12-06', 'Prototyping sprint', ['s-master'], 1],
  ['2022-02-14', 'Field study at the city library', ['s-master'], 2],
  ['2022-05-02', 'Usability tests, round two', ['s-master'], 1],
  ['2022-06-20', 'Exam: information design', ['s-master'], 1],
  ['2022-10-03', 'Thesis topic: maps of time', ['s-master'], 2],
  ['2023-01-16', 'Thesis draft', ['s-master'], 1],
  ['2023-05-22', 'Thesis prototype works', ['s-master', 'c-apps'], 2],
  ['2023-07-14', 'Graduation', ['s-master', 'p-family'], 3],

  // Work
  ['2020-11-02', 'First paid logo', ['l-free'], 2],
  ['2021-02-15', 'Menu design for the corner café', ['l-free'], 1],
  ['2021-07-12', 'Website for a dance school', ['l-free'], 1],
  ['2022-03-21', 'Brand refresh, local brewery', ['l-free'], 2],
  ['2022-09-12', 'Invoice season', ['l-free'], 1],
  ['2023-02-27', 'Last freelance invoice', ['l-free'], 1],
  ['2023-03-06', 'First day at Studio North', ['l-north'], 3],
  ['2023-04-17', 'Design system audit', ['l-north'], 1],
  ['2023-06-05', 'Client workshop in Porto', ['l-north', 'altrove'], 2],
  ['2023-10-09', 'Ship the banking app redesign', ['l-north'], 2],
  ['2023-12-15', 'Studio holiday party', ['l-north', 'p-friends'], 1],
  ['2024-02-12', 'Promoted to senior designer', ['l-north'], 3],
  ['2024-04-22', 'Weekly crit', ['l-north'], 1],
  ['2024-06-10', 'Conference talk: designing for slowness', ['l-north', 'altrove'], 2],
  ['2024-09-16', 'Hiring a junior', ['l-north'], 1],
  ['2024-11-25', 'Museum wayfinding pitch', ['l-north'], 2],
  ['2025-01-20', 'Museum project kickoff', ['l-north'], 1],
  ['2025-05-12', 'Wayfinding signs go up', ['l-north'], 2],
  ['2025-09-26', 'Goodbye lunch at Studio North', ['l-north', 'p-friends'], 2],
  ['2025-10-06', 'Fieldnote, day one', ['l-field'], 3],
  ['2025-10-20', 'Onboarding with the founders', ['l-field'], 1],
  ['2025-12-01', 'First user interviews', ['l-field'], 1],
  ['2026-02-09', 'Beta launch', ['l-field'], 3],
  ['2026-03-16', 'Offsite in the mountains', ['l-field', 'altrove'], 2],
  ['2026-05-04', 'Design review', ['l-field'], 1],
  ['2026-06-22', 'Seed round closes', ['l-field'], 2],
  ['2026-09-14', 'New team of four', ['l-field'], 2],
  ['2026-11-09', 'Roadmap for next year', ['l-field'], 1],
  ['2026-12-07', 'Year review', ['l-field'], 1, false, { period: 7 }],
  // What recurs is an event each time, marked with its rhythm.
  ['2026-12-03', 'Design review', ['l-field'], 1, false, { repeat: [4], time: '15:00', period: 7 }],
  ['2026-12-04', 'Call with the investors', ['l-field'], 2, false, { time: '11:00', period: 7 }],
  ['2026-12-08', 'Team standup', ['l-field'], 1, false, { repeat: [1, 2, 3, 4, 5], time: '09:30', period: 7 }],
  ['2026-12-09', 'Team standup', ['l-field'], 1, false, { repeat: [1, 2, 3, 4, 5], time: '09:30', period: 7 }],
  ['2026-12-10', 'Design review', ['l-field'], 1, false, { repeat: [4], time: '15:00', period: 7 }],
  ['2026-12-11', 'Team standup', ['l-field'], 1, false, { repeat: [1, 2, 3, 4, 5], time: '09:30', period: 7 }],

  // People
  ['2020-09-26', 'Housewarming in the new flat', ['p-friends'], 2],
  ['2020-12-25', 'Christmas at home', ['p-family'], 2],
  ['2021-03-13', 'Board games night', ['p-friends'], 1],
  ['2021-05-29', 'Grandma turns 90', ['p-family'], 2],
  ['2021-08-07', 'Lake day with friends', ['p-friends'], 1],
  ['2021-11-20', 'First gig after a long time', ['p-nights'], 2],
  ['2022-01-15', 'Dinner with Dad', ['p-family'], 1],
  ['2022-04-23', 'Met Maya at a friend’s party', ['p-maya', 'p-friends'], 3],
  ['2022-05-07', 'First date with Maya', ['p-maya'], 2],
  ['2022-07-16', 'Summer festival', ['p-nights', 'p-maya'], 2],
  ['2022-10-29', 'Halloween karaoke', ['p-nights', 'p-friends'], 1],
  ['2022-12-24', 'Christmas Eve at Mum’s', ['p-family'], 1],
  ['2023-02-18', 'Jazz club with Maya', ['p-nights', 'p-maya'], 1],
  ['2023-04-08', 'Sister’s birthday', ['p-family'], 1],
  ['2023-08-19', 'Moved in with Maya', ['p-maya'], 3],
  ['2023-11-11', 'Friends’ potluck', ['p-friends'], 1],
  ['2024-01-27', 'Cooking class with Maya', ['p-maya'], 1],
  ['2024-03-30', 'Sam’s wedding', ['p-friends'], 2],
  ['2024-06-29', 'Rooftop concert', ['p-nights'], 2],
  ['2024-09-07', 'Mum’s 60th birthday', ['p-family'], 2],
  ['2024-12-14', 'Secret Santa', ['p-friends'], 1],
  ['2025-02-22', 'Maya’s exhibition opening', ['p-maya'], 2],
  ['2025-04-26', 'Sister graduates', ['p-family'], 2],
  ['2025-06-21', 'Midsummer picnic', ['p-friends'], 1],
  ['2025-08-30', 'Concert in the old theatre', ['p-nights'], 2],
  ['2025-11-15', 'Dinner with Dad', ['p-family'], 1],
  ['2026-01-24', 'Friends’ ski weekend', ['p-friends', 'altrove'], 2],
  ['2026-03-28', 'Engaged', ['p-maya', 'p-family'], 3],
  ['2026-05-16', 'Record fair', ['p-nights'], 1],
  ['2026-07-11', 'Leo’s birthday', ['p-friends'], 1],
  ['2026-09-19', 'Open-air cinema', ['p-nights', 'p-maya'], 1],
  ['2026-10-31', 'Halloween at Sam’s', ['p-friends'], 1],
  ['2026-11-28', 'Sunday lunch with the family', ['p-family'], 1],
  ['2026-12-12', 'Dinner with Maya', ['p-maya'], 1],

  // Wellbeing
  ['2020-10-12', 'Joined the gym', ['b-body'], 2],
  ['2020-11-30', 'First 5K run', ['b-body'], 2],
  ['2021-02-01', 'Meditation, ten minutes a day', ['b-mind'], 1],
  ['2021-06-14', 'Swimming lessons', ['b-body'], 1],
  ['2022-01-10', 'Started therapy', ['b-mind'], 3],
  ['2022-03-07', 'Physio for the knee', ['b-body'], 1],
  ['2022-09-24', 'Half marathon', ['b-body'], 3],
  ['2023-01-09', 'Yoga on Mondays', ['b-body', 'b-mind'], 1],
  ['2023-09-11', 'Climbing gym', ['b-body', 'p-friends'], 1],
  ['2024-02-05', 'Sleep diary', ['b-mind'], 1],
  ['2024-05-18', 'Cycling to the coast', ['b-body', 'p-maya'], 2],
  ['2025-01-13', 'Check-up', ['b-body'], 1],
  ['2025-03-03', 'Back to therapy', ['b-mind'], 2],
  ['2025-07-19', 'Open water swim', ['b-body'], 2],
  ['2026-01-05', 'Running club', ['b-body', 'p-friends'], 1],
  ['2026-04-13', 'Phone-free evenings', ['b-mind'], 1],
  ['2026-10-04', 'Ten kilometres again', ['b-body'], 2],

  // Elsewhere
  ['2021-08-21', 'Interrail, first stop Vienna', ['altrove'], 3],
  ['2021-08-27', 'Night train to Budapest', ['altrove'], 1],
  ['2022-08-13', 'Camping in the hills', ['altrove', 'p-friends'], 2],
  ['2023-05-01', 'Weekend in Copenhagen', ['altrove', 'p-maya'], 2],
  ['2023-09-23', 'Wedding in Seville', ['altrove', 'p-friends'], 2],
  ['2024-07-20', 'Two weeks in Japan', ['altrove', 'p-maya'], 3],
  ['2024-10-12', 'Visit grandma by the sea', ['altrove', 'p-family'], 1],
  ['2025-05-30', 'Train to Paris', ['altrove'], 1],
  ['2025-08-09', 'Island hopping in Greece', ['altrove', 'p-maya'], 3],
  ['2026-04-25', 'Long weekend in Edinburgh', ['altrove'], 2],
  ['2026-08-15', 'Road trip up the coast', ['altrove', 'p-maya'], 2],

  // Side projects
  ['2021-04-03', 'A habit tracker nobody used', ['c-apps'], 1],
  ['2022-06-11', 'Recipe app for Maya', ['c-apps', 'p-maya'], 2],
  ['2023-11-25', 'Font pairing tool', ['c-apps'], 1],
  ['2024-08-31', 'Open-sourced the font tool', ['c-apps'], 2],
  ['2025-11-08', 'Game jam weekend', ['c-apps', 'p-friends'], 1],
  ['2026-11-29', 'A timeline that looks like a metro map', ['c-lines'], 2],
  ['2026-12-06', 'Pinch to zoom across four levels', ['c-lines'], 1],
  ['2026-12-13', 'Lines goes public', ['c-lines'], 3],

  // In mind: a date means "by then"; HORIZON means "sooner or later".
  ['2026-12-20', 'Christmas presents', ['p-family'], 1, true],
  ['2027-01-15', 'Ship Fieldnote 1.0', ['l-field'], 3, true],
  ['2027-02-06', 'Book the wedding venue', ['p-maya'], 2, true],
  ['2027-04-10', 'Half marathon, again', ['b-body'], 2, true],
  ['2027-06-19', 'Wedding', ['p-maya', 'p-family', 'p-friends'], 3, true],
  [HORIZON, 'Learn to sail', ['altrove'], 2, true],
  [HORIZON, 'Lines on a phone', ['c-lines'], 2, true],
] as [string, string, string[], number, boolean?, Partial<LifeEvent>?][]).map(([date, title, lines, w, mind = false, more], id) => ({ id, date, title, lines, w, mind, ...more }))

// Your own marks, as the app saves them: periods on a path, notes.
export const PERIODS: Period[] = [
  { id: 1, line: 's-master', name: 'Thesis', from: '2022-10-03', to: '2023-07-14' },
  { id: 2, line: 'l-north', name: 'Museum project', from: '2024-11-25', to: '2025-06-30' },
  { id: 3, line: 'l-field', name: 'Beta', from: '2025-12-01', to: '2026-06-22' },
  { id: 4, line: 'b-mind', name: 'Therapy', from: '2022-01-10', to: '2023-06-30' },
  { id: 5, line: 'b-mind', name: 'Therapy, again', from: '2025-03-03', to: null },
  { id: 6, line: 'p-maya', name: 'Long distance', from: '2022-09-01', to: '2023-03-31' },
  { id: 7, line: 'l-field', name: 'Launch', from: '2026-11-02', to: null },
]

const ref = (r: string, color: string, label: string) => `<span class="ref" contenteditable="false" data-ref="${r}" style="--l: ${color}">${label}</span>&nbsp;`
export const PEOPLE: Record<string, Person> = {
  me: { name: 'Me', pic: 'roundel' }, claude: { name: 'Claude', pic: 'spark' }, codex: { name: 'Codex', pic: 'prompt' },
}
export const NOTES: Note[] = [
  { id: 1, title: 'Why lines', pin: true, color: '#0063b1', at: 1765600000000, by: 'me',
    html: 'Time only goes one way. But I walk many paths in that one direction. #lines' },
  { id: 2, title: 'Wedding', color: '#c30052', at: 1765500000000, by: 'claude',
    hu: { by: 'claude', text: 'Two venues are free on 19 June. The second one needs an answer by Friday.', at: 1765500000000 },
    html: `Venue by February. Ask ${ref('p:p-family', '#1FA05A', '🏠 Family')}about the date. #wedding` },
  { id: 3, title: 'Fieldnote 1.0', at: 1765400000000, by: 'me',
    html: `Cut scope: <b>search</b> waits. ${ref('p:l-field', '#E4322B', '🧭 Fieldnote')}#work` },
  { id: 4, title: 'Books', color: '#498205', at: 1765300000000, by: 'codex',
    hu: { by: 'codex', text: 'Added Invisible Cities, from your chat with Maya', at: 1765300000000, seen: true },
    html: '<ul><li>The Design of Everyday Things</li><li>Four Thousand Weeks</li><li>Invisible Cities</li></ul>' },
]
