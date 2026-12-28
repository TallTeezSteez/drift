// HVAC wiring shapes for the whiteboard's library: boards, parts and accessories with a labeled, colored terminal for every
// connection, plus wires in the usual colors. The same parts list as the draw.io HVAC Wiring library
// (src-tauri/src/drawio/drift-plugin.js), drawn as plain whiteboard shapes: each terminal is its own small box, so a wire
// (an arrow) sticks to R or C or W, not just to the board, and stays attached when the part moves.
// Built when a board opens; nothing is stored here but the list.
import { convertToExcalidrawElements, FONT_FAMILY } from '@excalidraw/excalidraw';

type Side = 'top' | 'bottom' | 'left' | 'right';
type Row = [label: string, side: Side, terms: string[]];
type Part = [name: string, rows: Row[], note?: string];

const T: Side = 'top', B: Side = 'bottom', L: Side = 'left', R: Side = 'right';
const V24 = '24V', V120 = '120V', V240 = '240V';
const LINE3 = ['H', 'N', 'GND'], LINE240 = ['L1', 'L2', 'GND'];

const PARTS: Part[] = [
  ['Furnace control board', [[V24, T, ['R', 'C', 'W1', 'W2', 'G', 'Y1', 'Y2', 'HUM']], [V120, B, ['L1', 'N', 'XFMR', 'EAC', 'HUM', 'CIRC']]], 'Names vary by brand. Check the board.'],
  ['Air handler board', [[V24, T, ['R', 'C', 'W1', 'W2', 'G', 'Y', 'O/B']], [V240, B, LINE240]]],
  ['Condenser (AC)', [[V24, T, ['Y', 'C']], [V240, B, LINE240]]],
  ['Condenser 2-stage', [[V24, T, ['Y1', 'Y2', 'C']], [V240, B, LINE240]]],
  ['Heat pump (outdoor)', [[V24, T, ['R', 'C', 'Y', 'Y2', 'O/B', 'W/E']], [V240, B, LINE240]]],
  ['Thermostat: heat / cool', [[V24, B, ['R', 'C', 'W', 'G', 'Y']]]],
  ['Thermostat: 2 stage', [[V24, B, ['R', 'C', 'W1', 'W2', 'G', 'Y1', 'Y2']]]],
  ['Thermostat: heat pump', [[V24, B, ['R', 'C', 'G', 'Y', 'Y2', 'O/B', 'AUX', 'E']]]],
  ['Thermostat: dual fuel', [[V24, B, ['R', 'C', 'G', 'Y', 'O/B', 'W1', 'W2']], ['sensor', R, ['S1', 'S2']]]],
  ['Smart thermostat (ACC)', [[V24, B, ['RH', 'RC', 'C', 'W1', 'W2', 'G', 'Y1', 'Y2', 'O/B']], ['acc', R, ['ACC+', 'ACC-', 'PEK']]]],
  ['Zone panel: 2 zone', [['zone 1 stat', T, ['R', 'C', 'W', 'Y', 'G']], ['zone 2 stat', T, ['R', 'C', 'W', 'Y', 'G']], ['dampers', R, ['D1+', 'D1-', 'D2+', 'D2-']], ['to equipment', B, ['R', 'C', 'W1', 'W2', 'Y1', 'Y2', 'G']]]],
  ['Mini-split indoor terminals', [['comm', B, ['1', '2', '3', 'GND']]]],
  ['Mini-split outdoor terminals', [['comm', T, ['1', '2', '3', 'GND']], [V240, B, LINE240]]],
  ['Low voltage terminal strip', [['in', T, ['R', 'C', 'W', 'G', 'Y', 'O/B']], ['out', B, ['R', 'C', 'W', 'G', 'Y', 'O/B']]]],
  ['Transformer 40VA (120V / 24V)', [[V120, L, ['H', 'N']], [V24, R, ['R', 'C']]]],
  ['Isolation relay (SPDT)', [['coil', L, ['COIL', 'COIL']], ['contacts', R, ['COM', 'NO', 'NC']]]],
  ['Fan center / fan relay', [['coil', L, ['G', 'C']], [V120, R, ['COM', 'NO', 'NC']]]],
  ['Contactor', [['coil', L, ['A1', 'A2']], ['line', T, ['L1', 'L2']], ['load', B, ['T1', 'T2']]]],
  ['Current sensing switch', [['sense', L, ['CLAMP']], ['contacts', R, ['COM', 'NO']]], 'Clamp around the blower hot lead.'],
  ['Humidistat', [['', T, ['1', '2']]]],
  ['Dehumidistat', [['', T, ['1', '2']]]],
  ['Float / safety switch', [['', T, ['COM', 'NC', 'NO']]], 'NC opens on high water.'],
  ['Condensate pump', [['safety switch', T, ['COM', 'NC', 'NO']], [V120, B, LINE3]]],
  ['Dual run capacitor', [['', T, ['HERM', 'C', 'FAN']]]],
  ['Disconnect (240V)', [['line', T, ['L1', 'L2']], ['load', B, ['T1', 'T2']]]],
  ['Outlet / plug (120V)', [[V120, T, LINE3]]],
  ['Outdoor temp sensor', [['', L, ['S1', 'S2']]]],
  ['Bypass humidifier (24V solenoid)', [['solenoid', T, ['SOL', 'SOL']]]],
  ['Fan-powered humidifier', [['solenoid', T, ['SOL', 'SOL']], ['120V fan', B, LINE3]]],
  ['Steam humidifier', [['call', T, ['HUM', 'HUM']], ['blower', T, ['R', 'G']], [V240, B, LINE240]], 'Has its own power. Names vary by model.'],
  ['UV light (120V)', [[V120, T, LINE3]]],
  ['UV light (24V)', [[V24, T, ['24V', 'COM']]]],
  ['Electronic air cleaner', [[V120, T, LINE3]]],
  ['ERV / HRV', [['furnace interlock', T, ['R', 'G', 'C']], [V120, B, LINE3]]],
  ['Whole-home dehumidifier', [['call', T, ['R', 'DEHUM']], ['blower', T, ['G']], [V120, B, LINE3]]],
  ['Zone damper (24V)', [[V24, L, ['OPEN', 'COM', 'CLOSE']]]],
  ['Fresh air damper', [[V24, T, ['24V', 'COM']]]],
];

// Wire colors the trade uses. White wires are drawn gray so they show on white paper.
const RED = '#e03131', BLUE = '#1971c2', GRAY = '#868e96', GREEN = '#2f9e44', YELLOW = '#fab005', ORANGE = '#e8590c', PURPLE = '#9c36b5', INK = '#1e1e1e', CRIMSON = '#c92a2a';
const WIRES: [name: string, color: string, width: number, dashed?: boolean][] = [
  ['R wire (red, 24V hot)', RED, 2], ['C wire (blue, 24V common)', BLUE, 2], ['W wire (white, heat), drawn gray', GRAY, 2], ['G wire (green, fan)', GREEN, 2],
  ['Y wire (yellow, cooling)', YELLOW, 2], ['O/B wire (orange, reversing valve)', ORANGE, 2], ['Accessory wire (purple)', PURPLE, 2],
  ['Line voltage hot (black)', INK, 4], ['Neutral (white), drawn gray', GRAY, 4], ['240V L2 (red)', CRIMSON, 4], ['Ground (green, dashed)', GREEN, 4, true],
  ['Field wire to add (dashed)', INK, 2, true],
];

/** The color a terminal gets from its name: R is red, C blue, W gray, G green, Y yellow, O/B orange, accessories purple. */
function colorOf(t: string): string | null {
  if (/^(R|RH|RC|24V)$/.test(t)) return RED;
  if (/^(C|COM)$/.test(t)) return BLUE;
  if (/^(W|W1|W2|W\/E|AUX|E|N)$/.test(t)) return GRAY;
  if (/^(G|GND)$/.test(t)) return GREEN;
  if (/^Y\d?$/.test(t)) return YELLOW;
  if (t === 'O/B') return ORANGE;
  if (/^(HUM|DEHUM|ACC[+-]|PEK|SOL|EAC)$/.test(t)) return PURPLE;
  if (/^(L1|H|T1)$/.test(t)) return INK;
  if (/^(L2|T2)$/.test(t)) return CRIMSON;
  return null;
}

const TH = 24, GAP = 5, PAD = 18, SET = 16; // terminal height, space between terminals, edge padding, space between two groups
const tw = (t: string) => Math.max(30, t.length * 9 + 14);
const font = (FONT_FAMILY as Record<string, number>).Nunito ?? (FONT_FAMILY as Record<string, number>).Helvetica ?? 2;
let seq = 0;

function part([name, rows, note]: Part) {
  const side = (s: Side) => rows.filter((r) => r[1] === s);
  // how long each side's terminals run (top / bottom: side by side; left / right: stacked)
  const run = (s: Side) => side(s).reduce((n, r, i) => n + (i ? SET : 0) + r[2].reduce((m, t, j) => m + (j ? GAP : 0) + (s === T || s === B ? tw(t) : TH), 0), 0);
  const wide = (s: Side) => Math.max(0, ...side(s).flatMap((r) => r[2].map(tw)));
  const w = Math.max(190, run(T) + 2 * PAD, run(B) + 2 * PAD, name.length * 8.5 + wide(L) + wide(R) + 40, (note?.length ?? 0) * 5.6 + 24);
  const h = Math.max(note ? 130 : 110, run(L) + 2 * PAD + 20, run(R) + 2 * PAD + 20);
  const common = { roughness: 0, strokeWidth: 1 as const, fillStyle: 'solid' as const };
  const sk: unknown[] = [{ type: 'rectangle', x: 0, y: 0, width: w, height: h, ...common, strokeWidth: 2, backgroundColor: '#f8f9fa', strokeColor: INK, roundness: { type: 3 },
    label: { text: name, fontSize: 16, fontFamily: font, strokeColor: INK } }];
  // Captions go under the terminals (earlier in the list): a wire sticks to the topmost shape under the pointer, and it must
  // be the terminal, never the "24V" caption next to it.
  const terms: unknown[] = [];
  const small = (text: string, x: number, y: number, align: 'left' | 'center' | 'right') => sk.push({ type: 'text', text, x, y, fontSize: 11, fontFamily: font, strokeColor: GRAY, textAlign: align });
  for (const s of [T, B, L, R] as Side[]) {
    const across = s === T || s === B;
    let at = ((across ? w : h) - run(s)) / 2;
    side(s).forEach((r, i) => {
      if (i) at += SET;
      const start = at;
      r[2].forEach((t, j) => {
        if (j) at += GAP;
        const c = colorOf(t);
        const tW = across ? tw(t) : wide(s);
        // a terminal sits ON the edge, half in and half out, like a screw terminal on a real board
        const x = across ? at : s === L ? -tW / 2 : w - tW / 2;
        const y = across ? (s === T ? -TH / 2 : h - TH / 2) : at;
        terms.push({ type: 'rectangle', x, y, width: tW, height: TH, ...common, backgroundColor: c ?? '#ffffff', strokeColor: INK, roundness: null,
          label: { text: t, fontSize: 12, fontFamily: font, strokeColor: c && c !== YELLOW ? '#ffffff' : INK } });
        at += across ? tW : TH;
      });
      // what this set of terminals is (24V, 120V, coil...), just inside the board next to them
      if (r[0]) {
        if (across) small(r[0], start, s === T ? TH / 2 + 3 : h - TH / 2 - 17, 'left');
        else small(r[0], s === L ? wide(L) / 2 + 6 : w - wide(R) / 2 - 6 - r[0].length * 6, start - 15, 'left');
      }
    });
  }
  if (note) small(note, Math.max(8, (w - note.length * 5.6) / 2), h / 2 + 14, 'left'); // right under the name
  const group = `drift-hvac-g${++seq}`;
  const elements = convertToExcalidrawElements([...sk, ...terms] as never, { regenerateIds: true }).map((e) => ({ ...e, groupIds: [group] }));
  return { id: `drift-hvac-${name}`, status: 'published' as const, created: 1, name, elements };
}

function wire([name, color, width, dashed]: (typeof WIRES)[number]) {
  const elements = convertToExcalidrawElements([{ type: 'arrow', x: 0, y: 0, width: 160, height: 0, strokeColor: color, strokeWidth: width, roughness: 0,
    strokeStyle: dashed ? 'dashed' : 'solid', startArrowhead: null, endArrowhead: null, elbowed: true } as never], { regenerateIds: true });
  return { id: `drift-hvac-${name}`, status: 'published' as const, created: 1, name, elements };
}

/** Every HVAC library item, wires first. Ids are steady ("drift-hvac-<name>"), so they are added once and never doubled. */
export const hvacLibrary = () => [...WIRES.map(wire), ...PARTS.map(part)];
