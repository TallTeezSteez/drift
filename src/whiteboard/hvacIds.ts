/** Library items Drift adds itself (the HVAC wiring shapes) carry this id prefix, so they are never saved into the owner's own library file. */
export const isHvac = (id: unknown) => typeof id === 'string' && id.startsWith('drift-hvac-');
