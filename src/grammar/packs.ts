// Word packs: ready-made lists of trade words for the spelling check, turned on in Settings > Grammar.
// A pack only adds words (nothing is flagged because of it), and it is loaded only when it is on.
export interface Pack { id: string; name: string; hint: string; words: string[] }

const HVAC = `hvac hvacr minisplit minisplits lineset linesets subcooling subcool superheat ductwork ductboard plenum plenums takeoff takeoffs wye wyes
mastic manometer txv txvs teq downflow upflow counterflow cfm btu btus btuh seer hspf afue eer cop schrader evac tstat tstats heatpump airhandler rtu rtus
mau erv ervs hrv hrvs vav vrf vrv trunkline flexduct snaplock sheetmetal romex thhn emt ptrap drainpan pvc cpvc pex silfos puron deltat wetbulb drybulb
psychrometric psychrometrics acca ashrae nate epa osha nec imc irc ipc ufc iecc hers esp tesp inwc iwc psig psia mfd vfd ecm psc rollout hsi natgas
driplegs csst blackpipe unistrut allthread punchlist walkthrough roughin trimout changeout economizer economizers contactor contactors ignitor ignitors
inducer inducers thermopile condensate brazing brazed swage swaged swaging reclaim dehumidifier dehumidifiers
ecobee aprilaire honeywell resideo trane lennox carrier goodman rheem ruud daikin mitsubishi bryant amana york bosch payne tempstar heil comfortmaker
ducane fujitsu gree midea navien rinnai noritz grundfos caleffi copeland sporlan danfoss fieldpiece testo dewalt ridgid rectorseal diversitech supco
genteq aosmith`.split(/\s+/).filter(Boolean);

export const PACKS: Pack[] = [
  { id: 'hvac', name: 'HVAC words', hint: 'Trade words, short forms and brand names (lineset, subcooling, TXV, SEER, Lennox…).', words: HVAC },
];

export const packWords = (ids: string[]): string[] => PACKS.filter((p) => ids.includes(p.id)).flatMap((p) => p.words);
