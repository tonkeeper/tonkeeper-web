const BIDI_CONTROLS = /[‪-‮⁦-⁩]/g;

export const stripBidiControls = (text: string): string => text.replace(BIDI_CONTROLS, '');
