// TSV serialize: the text the phone reads (phone/src/LinesData.java parses it). Records:
//   T <today> <store | demo> <format 2>
//   S kinds <w>:<level>,...                    the PC's kind → level (level 1 Big .. 4 Trivial)
//   S open <HH:MM>=<d,d,d,d,d,d,d>;...         the PC's opening level per time slot, Monday first (0 Big .. 3 Trivial)
//   P <index> <parent index | -1> <RRGGBB> <first event date> <last event date> <ended 0|1> <name>
//   E <date | someday> <w kind 1-3> <fixed level 1-4 | 0 = by kind> <mind 0|1> <path indexes, comma> <title>  (newest first)
import type { PhoneData } from './transform.ts'

export const tsv = (d: PhoneData): string => [
  `T\t${d.today}\t${d.source}\t2`,
  `S\tkinds\t${d.kinds}`,
  `S\topen\t${d.open}`,
  ...d.paths.map(p => ['P', p.index, p.parent, p.color, p.first, p.last, p.ended ? 1 : 0, p.name].join('\t')),
  ...d.events.map(e => ['E', e.date, e.w, e.level, e.mind ? 1 : 0, e.paths.join(','), e.title].join('\t')),
].join('\n') + '\n'
